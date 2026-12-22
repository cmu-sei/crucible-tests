#!/bin/bash

# Crucible Playwright Test Runner
# Convenient script for running tests for different Crucible applications

set -e

# Load service URLs from the appropriate env file.
#
# CRUCIBLE_TARGET (aspire|minikube) selects between deployment topologies:
#   - aspire   : each app on its own localhost:<port> (default)
#   - minikube : single ingress host (https://crucible/<app>)
#
# When unset, .env is sourced (back-compat with the original setup).
# A `--target <name>` flag (parsed below) overrides the environment variable.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Pre-scan for --target so the env file is loaded before anything else.
for ((i=1; i<=$#; i++)); do
    if [ "${!i}" = "--target" ]; then
        next=$((i+1))
        export CRUCIBLE_TARGET="${!next}"
        break
    fi
done

load_target_env() {
    local file
    if [ -n "$CRUCIBLE_TARGET" ]; then
        file="$SCRIPT_DIR/.env.${CRUCIBLE_TARGET}"
        if [ ! -f "$file" ]; then
            echo "Error: CRUCIBLE_TARGET=${CRUCIBLE_TARGET} but ${file} does not exist." >&2
            exit 1
        fi
    else
        file="$SCRIPT_DIR/.env"
    fi
    if [ -f "$file" ]; then
        set -a
        # shellcheck disable=SC1090
        source "$file"
        set +a
    fi
    # Optional per-user override file, always loaded last.
    if [ -f "$SCRIPT_DIR/.env.local" ]; then
        set -a
        # shellcheck disable=SC1091
        source "$SCRIPT_DIR/.env.local"
        set +a
    fi
}
# All supported apps
ALL_APPS="keycloak blueprint player playerVm console cite gameboard topomojo steamfitter moodle alloy caster gallery"

# Map app name to apps it depends on (space-separated)
get_app_deps() {
    local app="$1"
    case "$app" in
        console) echo "player playerVm";;
        gameboard) echo "topomojo";;
        playerVm) echo "player";;
        *) echo "";;
    esac
}

# Map app name to its UI URL from .env
get_app_url() {
    local app="$1"
    case "$app" in
        keycloak)    echo "${KEYCLOAK_URL}";;
        blueprint)   echo "${BLUEPRINT_UI_URL:-http://localhost:4725}";;
        player)      echo "${PLAYER_UI_URL:-http://localhost:4301}";;
        playerVm)    echo "${PLAYERVM_UI_URL:-http://localhost:4303}";;
        console)     echo "${CONSOLE_UI_URL:-http://localhost:4305}";;
        cite)        echo "${CITE_UI_URL:-http://localhost:4721}";;
        gameboard)   echo "${GAMEBOARD_UI_URL:-http://localhost:4202}";;
        topomojo)    echo "${TOPOMOJO_UI_URL:-http://localhost:4201}";;
        steamfitter) echo "${STEAMFITTER_UI_URL:-http://localhost:4401}";;
        moodle)      echo "${MOODLE_URL:-http://localhost:8081}";;
        alloy)       echo "${ALLOY_UI_URL:-http://localhost:4403}";;
        caster)      echo "${CASTER_UI_URL:-http://localhost:4310}";;
        gallery)     echo "${GALLERY_UI_URL:-http://localhost:4723}";;
        *) echo "";;
    esac
}

# Map app name to its API URL, or empty when the app has no separate API.
#
# Checking the API as well as the UI matters because the two fail independently:
# the Angular UI is served by its own dev server and boots fine with a dead API,
# so a UI-only check reports a green stack while every test fails on missing data.
# (Seen for real: caster-api FailedToStart left the UI healthy on :4310 while
# :4309 accepted connections and never answered, which surfaced as a pile of
# baffling assertion failures instead of "the API is down".)
#
# Deliberately unset (no default) so an env file that omits an API URL — e.g. the
# minikube target, which fronts everything through one ingress host — simply skips
# the extra probe rather than checking a bogus localhost port.
get_app_api_url() {
    local app="$1"
    case "$app" in
        blueprint)   echo "${BLUEPRINT_API_URL}";;
        player)      echo "${PLAYER_API_URL}";;
        playerVm)    echo "${PLAYERVM_API_URL}";;
        cite)        echo "${CITE_API_URL}";;
        gameboard)   echo "${GAMEBOARD_API_URL}";;
        topomojo)    echo "${TOPOMOJO_API_URL}";;
        steamfitter) echo "${STEAMFITTER_API_URL}";;
        alloy)       echo "${ALLOY_API_URL}";;
        caster)      echo "${CASTER_API_URL}";;
        gallery)     echo "${GALLERY_API_URL}";;
        *) echo "";;
    esac
}

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

print_header() {
    echo -e "${BLUE}=========================================="
    echo -e "$1"
    echo -e "==========================================${NC}"
    echo ""
}

print_success() {
    echo -e "${GREEN}✓ $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}⚠ $1${NC}"
}

print_error() {
    echo -e "${RED}✗ $1${NC}"
}

# Probe one URL for liveness. Any HTTP response counts as up — a 401 or 404 still
# proves something is listening and answering, which is all this check is for.
#
# --max-time is essential, not cosmetic: an Aspire proxy whose backing process died
# still accepts the TCP connection and then never replies, so an untimed curl hangs
# forever instead of reporting the service as down.
probe_url() {
    local url="$1"
    local curl_flags=(-s -o /dev/null --max-time 10)
    [[ "$url" == https://* ]] && curl_flags+=(-k)
    curl "${curl_flags[@]}" "$url" > /dev/null 2>&1
}

# Check Caster's module source: the Gitea that serves the test module catalog.
#
# caster-api is configured with the Gitea repository as a module source whether or
# not Gitea is running, so with Gitea down Caster still reports a configured source
# and every module listing hangs on the git fetch. That surfaces as 10s API timeouts
# across the module specs instead of "Gitea is down", so check it up front: Gitea
# answers its health check, and the catalog repository the specs read exists.
#
# Unset GITEA_URL (e.g. the minikube target) skips the check rather than probing a
# bogus localhost port. Prints its own result lines; returns non-zero on failure.
check_caster_module_source() {
    [ -z "$GITEA_URL" ] && return 0
    local ok=0
    if curl -s -o /dev/null --max-time 10 -f "$GITEA_URL/api/healthz"; then
        print_success "Gitea, Caster's module source ($GITEA_URL)"
    else
        print_error "Gitea (Caster's module source) not accessible at $GITEA_URL"
        echo "    Start it with Launch__Gitea=true, or start the 'gitea' and 'gitea-seed' resources in the Aspire dashboard."
        return 1
    fi
    if curl -s -o /dev/null --max-time 10 -f "$GITEA_URL/api/v1/repos/$GITEA_CATALOG_REPO"; then
        print_success "Caster test module catalog ($GITEA_CATALOG_REPO)"
    else
        print_error "Caster test module catalog $GITEA_CATALOG_REPO not found in Gitea"
        echo "    Publish it with: caster/module-catalog/publish.sh"
        ok=1
    fi
    return $ok
}

# Check if services are running
# Usage: check_services [app ...]
# With no args, checks Keycloak + Aspire only.
# With app names, also checks each app's UI URL and (when defined) its API URL.
check_services() {
    echo -e "${BLUE}Checking required services...${NC}"

    local all_ok=true

    # Keycloak is always required (handles auth for all apps)
    if probe_url "$KEYCLOAK_URL"; then
        print_success "Keycloak ($KEYCLOAK_URL)"
    else
        print_error "Keycloak not accessible at $KEYCLOAK_URL"
        all_ok=false
    fi

    # Aspire dashboard is optional and only relevant under the aspire target
    if [ -n "$ASPIRE_DASHBOARD_URL" ]; then
        if probe_url "$ASPIRE_DASHBOARD_URL"; then
            print_success "Aspire Dashboard ($ASPIRE_DASHBOARD_URL)"
        else
            print_warning "Aspire Dashboard not accessible (optional)"
        fi
    fi

    # Check each requested app: UI first, then its API if this target defines one.
    for app in "$@"; do
        [ "$app" = "keycloak" ] && continue  # already checked above
        local url api_url
        url=$(get_app_url "$app")
        if [ -z "$url" ]; then
            print_warning "Unknown app: $app (skipping health check)"
            continue
        fi
        if probe_url "$url"; then
            print_success "$app UI ($url)"
        else
            print_error "$app UI not accessible at $url"
            all_ok=false
        fi

        api_url=$(get_app_api_url "$app")
        if [ -n "$api_url" ]; then
            if probe_url "$api_url"; then
                print_success "$app API ($api_url)"
            else
                print_error "$app API not accessible at $api_url"
                all_ok=false
            fi
        fi
    done

    # Caster's specs also need its module source. A run with no app named runs every
    # app's specs, Caster's included, so it needs the check too.
    if [ $# -eq 0 ] || [[ " $* " == *" caster "* ]]; then
        check_caster_module_source || all_ok=false
    fi

    echo ""

    if [ "$all_ok" = false ]; then
        print_error "Required services are not running!"
        echo ""
        echo "Please start Aspire services:"
        echo "  cd /workspaces/crucible-development/Crucible.AppHost && dotnet run"
        echo ""
        exit 1
    fi
}

# Show usage
show_usage() {
    cat << EOF
Crucible Playwright Test Runner

Usage: $0 [app|command] [options]

Applications:
  keycloak               Run Keycloak (Identity Provider) tests
  blueprint              Run Blueprint tests
  player                 Run Player tests
  playerVm               Run Player VM tests
  console                Run Console tests
  cite                   Run CITE tests
  gameboard              Run Gameboard tests
  topomojo               Run TopoMojo tests
  steamfitter            Run Steamfitter tests
  moodle                 Run Moodle tests
  alloy                  Run Alloy tests
  caster                 Run Caster tests
  gallery                Run Gallery tests

Commands:
  all                    Run all tests for all apps
  quick                  Run quick smoke tests
  ui [app]               Run tests in UI mode (optionally for specific app)
  headed [app]           Run tests in headed mode (optionally for specific app)
  debug [app]            Run tests in debug mode (optionally for specific app)
  report                 Show test report
  help                   Show this help message

Options:
  -h, --help             Show this help message and exit
  --no-check            Skip service health checks
  --verbose, -v         Echo each test's stdout/stderr to the terminal too.
                        By default that output goes only to the .logs/ file,
                        keeping the live progress display readable.
  --filter <pattern>    Filter tests by pattern
  --app <app>           Run tests for specific app
  --browser <name>      Run tests in specific browser(s): chromium | firefox | webkit | all (all three).
                        Default: chromium. Sets CRUCIBLE_BROWSERS env var.
  --exclude <app>       Exclude an app from the run (repeatable). Filters out
                        all specs under that app's directory (one combined
                        --grep-invert with --theme) and sets
                        CRUCIBLE_EXCLUDE_APPS so global setup/teardown skip
                        the app's provisioning and purge.
  --theme <name>        Run only the light or dark variant of themed tests:
                        light | dark. Tests that aren't parameterized by theme
                        still run. When omitted, both themes run (default).
  --workers <n>         Number of parallel workers (passed to Playwright).
                        Accepts a count (e.g. 4) or a percentage (e.g. 50%).
                        When omitted, the playwright.config.ts default is used.
  --target <name>       Deployment target: aspire (default) | minikube.
                        Selects which .env.<name> file to load. Can also be
                        set via the CRUCIBLE_TARGET environment variable.

Examples:
  $0 all                          # Run all tests for all apps (chromium only)
  $0 blueprint                    # Run all Blueprint tests
  $0 quick --app blueprint        # Run Blueprint smoke tests
  $0 ui blueprint                 # Run Blueprint tests in UI mode
  $0 --filter login --app player  # Run Player tests matching 'login'
  $0 blueprint --target minikube  # Run Blueprint tests against a minikube deployment
  $0 all --browser all            # Run all tests in chromium, firefox and webkit
  $0 all --browser firefox        # Run all tests in firefox only
  $0 all --exclude moodle         # Run all tests except Moodle
  $0 all --workers 4              # Run all tests with 4 parallel workers
  $0 player --theme light         # Run Player tests in light theme only

EOF
}

# Parse arguments
COMMAND=${1:-help}
APP=""
NO_CHECK=false
FILTER=""
BROWSER=""
WORKERS=""
THEME=""
VERBOSE=false
SHOW_HELP=false
EXCLUDE_APPS=()

case "$COMMAND" in
    -h|--help)
        SHOW_HELP=true
        ;;
esac

shift 2>/dev/null || true

while [[ $# -gt 0 ]]; do
    case $1 in
        -h|--help)
            SHOW_HELP=true
            shift
            ;;
        --no-check)
            NO_CHECK=true
            shift
            ;;
        --verbose|-v)
            VERBOSE=true
            shift
            ;;
        --filter)
            FILTER="$2"
            shift 2
            ;;
        --app)
            APP="$2"
            shift 2
            ;;
        --browser)
            case "$2" in
                chromium|firefox|webkit|all)
                    BROWSER="$2"
                    ;;
                *)
                    print_error "Invalid --browser value: '$2' (valid values: chromium, firefox, webkit, all)"
                    exit 1
                    ;;
            esac
            shift 2
            ;;
        --exclude)
            EXCLUDE_APPS+=("$2")
            shift 2
            ;;
        --theme)
            case "$2" in
                light|dark)
                    THEME="$2"
                    ;;
                *)
                    print_error "Invalid --theme value: '$2' (valid values: light, dark)"
                    exit 1
                    ;;
            esac
            shift 2
            ;;
        --workers)
            if ! [[ "$2" =~ ^[0-9]+%?$ ]]; then
                print_error "Invalid --workers value: '$2' (expected a count like 4 or a percentage like 50%)"
                exit 1
            fi
            WORKERS="$2"
            shift 2
            ;;
        --target)
            # Already consumed by the pre-scan above; just skip the value.
            shift 2
            ;;
        *)
            # Check if it's a known app name
            if echo "$ALL_APPS" | grep -qw "$1"; then
                APP="$1"
                shift
            else
                echo "Unknown option: $1"
                show_usage
                exit 1
            fi
            ;;
    esac
done

if [ "$SHOW_HELP" = true ]; then
    show_usage
    exit 0
fi

load_target_env

# Export CRUCIBLE_BROWSERS based on --browser flag (after env load so it takes precedence).
case "$BROWSER" in
    chromium) export CRUCIBLE_BROWSERS=chromium ;;
    firefox)  export CRUCIBLE_BROWSERS=firefox ;;
    webkit)   export CRUCIBLE_BROWSERS=webkit ;;
    all)      export CRUCIBLE_BROWSERS=chromium,firefox,webkit ;;
    "")       ;; # Not set: playwright.config.ts uses its default (chromium)
esac

# Resolve infrastructure URLs (with defaults)
KEYCLOAK_URL="${KEYCLOAK_URL:-https://localhost:8443}"
ASPIRE_DASHBOARD_URL="${ASPIRE_DASHBOARD_URL:-https://localhost:17088}"
GITEA_CATALOG_REPO="${GITEA_CATALOG_REPO:-crucible/crucible-terraform-modules}"

# Determine which app(s) to health-check
TARGET_APP=""
if [ -n "$APP" ]; then
    TARGET_APP="$APP"
elif echo "$ALL_APPS" | grep -qw "$COMMAND"; then
    TARGET_APP="$COMMAND"
fi

# In verbose mode the progress-bar reporter echoes each test's stdout/stderr to
# the terminal as well as the log. By default that output goes only to the log,
# keeping the live terminal readable.
if [ "$VERBOSE" = true ]; then
    export CRUCIBLE_VERBOSE=1
fi

# Set up logging: capture the full output of this run (stdout + stderr, the
# service health check, and all Playwright output) to a timestamped file under
# .logs/ so past runs can be reviewed in full. Skipped for non-runs (help,
# report) and the interactive GUI modes (ui, debug) which have no useful log.
case "$COMMAND" in
    help|--help|-h|report|ui|debug)
        ;;
    *)
        LOG_DIR="$SCRIPT_DIR/.logs"
        mkdir -p "$LOG_DIR"
        LOG_FILE="$LOG_DIR/$(date +%Y%m%d-%H%M%S)-${COMMAND}${APP:+-$APP}.log"
        # Redirect this script's own output (health check, headers, summary)
        # through tee so it lands in both the terminal and the log file.
        exec > >(tee -a "$LOG_FILE") 2>&1
        echo -e "${BLUE}Logging full output to: $LOG_FILE${NC}"
        echo ""
        # The progress-bar reporter owns the Playwright test output: it paints
        # colored lines + a bottom-pinned bar to /dev/tty (kept off this tee pipe,
        # so it never pollutes the log) and appends a clean plain-text copy of each
        # line to the same log file via CRUCIBLE_LOG_FILE.
        export CRUCIBLE_LOG_FILE="$LOG_FILE"
        ;;
esac

# Check services unless --no-check is specified
if [ "$NO_CHECK" = false ] && [ "$COMMAND" != "help" ] && [ "$COMMAND" != "report" ]; then
    if [ -n "$TARGET_APP" ]; then
        check_services "$TARGET_APP" $(get_app_deps "$TARGET_APP")
    else
        # Running all apps or no specific app - just check infrastructure
        check_services
    fi
fi

# Build the Playwright --workers argument (empty = use the config default).
WORKERS_ARG=""
if [ -n "$WORKERS" ]; then
    WORKERS_ARG="--workers $WORKERS"
fi

# Build ONE Playwright --grep-invert argument from --theme and --exclude: repeated
# --grep-invert flags don't combine (Playwright honors only the last one), so every
# exclusion is joined into a single OR pattern.
# Themed specs title their describe blocks "<theme> theme › ...", so excluding the
# other theme keeps the requested one plus every test that isn't themed at all.
# A test's grep title is " <project> <file path> <describes> <title>", so
# "(^| )(cite|player)/" excludes every spec under those app directories without
# also catching a subdirectory such as blueprint's ".../admin-gallery-and-cite/".
INVERT_PATTERNS=()
case "$THEME" in
    light) INVERT_PATTERNS+=("dark theme ›") ;;
    dark)  INVERT_PATTERNS+=("light theme ›") ;;
esac
if [ ${#EXCLUDE_APPS[@]} -gt 0 ]; then
    INVERT_PATTERNS+=("(^| )($(IFS='|'; echo "${EXCLUDE_APPS[*]}"))/")
    # Tell global setup/teardown too, so an excluded app is neither provisioned
    # nor purged (playwright-run-filters.ts pathFiltersIncludeApp).
    CRUCIBLE_EXCLUDE_APPS=$(IFS=','; echo "${EXCLUDE_APPS[*]}")
    export CRUCIBLE_EXCLUDE_APPS
fi
GREP_INVERT_ARGS=()
if [ ${#INVERT_PATTERNS[@]} -gt 0 ]; then
    GREP_INVERT_ARGS=(--grep-invert "$(IFS='|'; echo "${INVERT_PATTERNS[*]}")")
fi

# Execute command
case $COMMAND in
    all)
        print_header "Running All Tests"
        if [ -n "$APP" ]; then
            print_warning "Running tests for app: $APP"
            if [ -n "$FILTER" ]; then
                npx playwright test "$APP/tests/" "${GREP_INVERT_ARGS[@]}" $WORKERS_ARG --grep "$FILTER"
            else
                npx playwright test "$APP/tests/" "${GREP_INVERT_ARGS[@]}" $WORKERS_ARG
            fi
        else
            if [ -n "$FILTER" ]; then
                npx playwright test "${GREP_INVERT_ARGS[@]}" $WORKERS_ARG --grep "$FILTER"
            else
                npx playwright test "${GREP_INVERT_ARGS[@]}" $WORKERS_ARG
            fi
        fi
        ;;

    quick)
        print_header "Running Quick Smoke Tests"
        if [ -n "$APP" ]; then
            print_warning "Running smoke tests for: $APP"
            npx playwright test "$APP/tests/" "${GREP_INVERT_ARGS[@]}" $WORKERS_ARG --grep "login|home"
        else
            print_warning "Running smoke tests for all apps"
            npx playwright test "${GREP_INVERT_ARGS[@]}" $WORKERS_ARG --grep "login|home"
        fi
        print_success "Smoke tests complete!"
        ;;

    ui)
        print_header "Running Tests in UI Mode"
        TEST_PATH=""
        if [ -n "$APP" ]; then
            TEST_PATH="$APP/tests/"
            print_warning "Running UI tests for: $APP"
        fi
        if [ -n "$FILTER" ]; then
            npx playwright test "$TEST_PATH" "${GREP_INVERT_ARGS[@]}" --ui --grep "$FILTER"
        else
            npx playwright test "$TEST_PATH" "${GREP_INVERT_ARGS[@]}" --ui
        fi
        ;;

    headed)
        print_header "Running Tests in Headed Mode"
        TEST_PATH=""
        if [ -n "$APP" ]; then
            TEST_PATH="$APP/tests/"
            print_warning "Running headed tests for: $APP"
        fi
        if [ -n "$FILTER" ]; then
            npx playwright test "$TEST_PATH" "${GREP_INVERT_ARGS[@]}" $WORKERS_ARG --headed --grep "$FILTER"
        else
            npx playwright test "$TEST_PATH" "${GREP_INVERT_ARGS[@]}" $WORKERS_ARG --headed
        fi
        ;;

    debug)
        print_header "Running Tests in Debug Mode"
        TEST_PATH=""
        if [ -n "$APP" ]; then
            TEST_PATH="$APP/tests/"
            print_warning "Running debug tests for: $APP"
        fi
        if [ -n "$FILTER" ]; then
            npx playwright test "$TEST_PATH" "${GREP_INVERT_ARGS[@]}" --debug --grep "$FILTER"
        else
            npx playwright test "$TEST_PATH" "${GREP_INVERT_ARGS[@]}" --debug
        fi
        ;;

    report)
        print_header "Opening Test Report"
        npx playwright show-report
        ;;

    help|--help|-h)
        show_usage
        ;;

    *)
        # Check if the command is a known app name
        if echo "$ALL_APPS" | grep -qw "$COMMAND"; then
            print_header "Running $COMMAND Tests"
            if [ -n "$FILTER" ]; then
                npx playwright test "$COMMAND/tests/" "${GREP_INVERT_ARGS[@]}" $WORKERS_ARG --grep "$FILTER"
            else
                npx playwright test "$COMMAND/tests/" "${GREP_INVERT_ARGS[@]}" $WORKERS_ARG
            fi
        else
            echo -e "${RED}Unknown command: $COMMAND${NC}"
            echo ""
            show_usage
            exit 1
        fi
        ;;
esac

echo ""
print_success "Done!"
