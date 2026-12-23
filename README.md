# Crucible Playwright Tests

End-to-end tests for the Crucible platform using [Playwright](https://playwright.dev/), organized by application.

## Prerequisites

These tests are designed to run from the [crucible-development](https://github.com/cmu-sei/crucible-development) dev container. The dev container automatically installs all dependencies (Node.js, Playwright browsers, and npm packages) during container creation — no manual setup required.

## Test Agents

The dev container automatically initializes three [Playwright test agents](https://playwright.dev/docs/test-agents) These agents allow you to plan, generate, and fix tests by interacting with a real browser.

| Agent | Purpose |
|-------|---------|
| **playwright-test-planner** | Explores a running application in a browser and produces a comprehensive test plan markdown file |
| **playwright-test-generator** | Executes test plan steps in a real browser and generates `.spec.ts` files from the recorded actions |
| **playwright-test-healer** | Runs failing tests, debugs them in a live browser, and fixes the test code |

To use the agents, describe what you need. The right agent is automatically selected:

- *"Create a test plan for the Player application"* — the **planner** explores the Player UI and saves a test plan
- *"Generate tests for the Blueprint authentication section"* — the **generator** creates spec files from the test plan
- *"Fix the failing Blueprint tests"* — the **healer** debugs and repairs broken tests

To generate comprehensive coverage for an application, use a prompt like:

> @"playwright-test-generator (agent)" look at the `<app>-test-plan.md` and generate all tests mentioned in the test plan with multiple agents running in parallel using the established shared fixtures and authentication mechanism. Read the application documentation for additional context and add test-plan coverage where necessary.

The agents require Crucible services to be running since they interact with the applications through a real browser.

The Claude agent definitions are stored in `.claude/agents/`. The
repository-local `.mcp.json` starts the `playwright-test` MCP server using this
suite's Playwright configuration.

### Codex Agents

Codex uses equivalent project-scoped agents in `.codex/agents/`:
`playwright-test-planner`, `playwright-test-generator`, and
`playwright-test-healer`. The `.codex/config.toml` file starts the local
`playwright-test` MCP server using this repository's Playwright configuration.

From a Codex session opened in this repository, prefer the repository-local
skills in `.codex/skills/`. They explicitly dispatch the matching agent role
and wait for it to complete:

```text
$plan-crucible-tests Plan CITE team-management coverage.
$generate-crucible-tests Implement CITE scenario "Create a team".
$heal-crucible-tests Repair the failing gameboard leaderboard spec.
```

Name the target app and the feature, test-plan scenario, or failing spec in the
prompt. Include the failing command, logs, trace, or screenshot when healing a
test. Use `/mcp` to confirm that `playwright-test` is connected before
browser-driven work.

Use `/agent playwright-test-planner`, `/agent playwright-test-generator`, or
`/agent playwright-test-healer` if project skills are unavailable in
the Codex surface. Crucible services must be running before any agent can
drive the browser or run an end-to-end test.

## Running Tests

Before running tests, start the Crucible services using one of the VS Code launch profiles (F5) or `aspire run` from the AppHost directory.

### Using the VS Code Playwright Extension

The dev container includes the [Playwright Test for VS Code](https://marketplace.visualstudio.com/items?itemName=ms-playwright.playwright) extension, pre-configured to use this test suite.

#### Opening the Test Explorer

1. Click the **Testing** icon (beaker) in the VS Code Activity Bar, or press `Ctrl+Shift+T`
2. The test tree shows all applications and their spec files — expand any app to see individual tests

#### Running Tests

- **Run a single test** — hover over a test name and click the **Run** (▶) button
- **Run a file or suite** — click **Run** on a parent node (e.g., an app folder or `describe` block)
- **Run all tests** — click **Run** at the top of the test tree
- **Keyboard shortcut** — select a test and press `Ctrl+Shift+R` to run it

#### Watching the Browser (Headed Mode)

Check **Show browser** at the top of the Testing panel to launch a visible Chromium window when tests run. This is useful for understanding what a test does or diagnosing failures.

#### Debugging Tests

1. Set breakpoints in any `.spec.ts` file by clicking the gutter
2. Right-click a test in the test tree and choose **Debug Test**, or click the **Debug** icon next to the test name
3. The test pauses at your breakpoints — use the VS Code debug toolbar to step through code
4. The browser stays open while paused, so you can inspect the page in DevTools

#### Picking a Locator

The extension includes a **Pick locator** tool that helps you find robust selectors:

1. Check **Show browser** and run any test so a browser window opens
2. Click **Pick locator** in the Testing panel toolbar
3. Hover over elements in the browser — the extension generates a recommended Playwright locator
4. Click an element to copy the locator to your clipboard for use in test code

#### Viewing Traces

After a test fails, click the **Show trace** link in the test results to open the [Playwright Trace Viewer](https://playwright.dev/docs/trace-viewer). The trace shows a timeline of every action with DOM snapshots, network requests, and console logs.

#### Filtering and Searching

- Use the **Filter** text box at the top of the test tree to search tests by name (e.g., type `login` to show only login-related tests)
- Use the **@failed** filter to re-display only tests that failed on the last run

#### Selecting a Browser Project

The extension reads browser projects from `playwright.config.ts`. Click the **Select Default Profile** dropdown in the Testing panel to choose between configured projects (Chromium, Firefox or WebKit). The dev container installs all three; elsewhere, run `npx playwright install firefox webkit`, and on Linux `npx playwright install-deps webkit` for WebKit's system libraries. WebKit (the engine behind Safari) needs the realm to send `max-age=0` for HSTS (`strictTransportSecurity`, already set in crucible-development's `crucible-realm.json`). Keycloak still sends HSTS with its static files, which would make WebKit upgrade every `http://localhost:*` app URL to HTTPS; the shared fixtures drop that header (`dropKeycloakHsts` in `shared-fixtures.ts`), so build new app fixtures on `base` from there. The suite signs in once with Chromium in global setup, so Chromium must be installed even for a WebKit-only run. `--browser all` runs all three.

### Using the Command Line

```bash
cd /mnt/data/crucible/crucible-tests

# Run tests for a specific application
./run-tests.sh topomojo
./run-tests.sh blueprint
./run-tests.sh player

# Run all tests
./run-tests.sh all

# Run all tests for a specific app (equivalent to the app shorthand above)
./run-tests.sh all --app cite

# Smoke tests (matches tests with "login" or "home" in the name)
./run-tests.sh quick --app gameboard
./run-tests.sh quick                   # all apps

# Interactive UI mode
./run-tests.sh ui caster

# Headed mode (see browser)
./run-tests.sh headed alloy

# Debug mode
./run-tests.sh debug steamfitter

# Filter tests by pattern
./run-tests.sh gallery --filter "home"
./run-tests.sh all --filter login --app player

# Control the number of parallel workers (count or percentage)
./run-tests.sh all --workers 4
./run-tests.sh cite --workers 50%

# Run only the light (or dark) variant of theme-parameterized tests
./run-tests.sh player --theme light
./run-tests.sh all --theme dark

# Skip service health checks
./run-tests.sh topomojo --no-check

# View test report
./run-tests.sh report

# Direct Playwright commands
npx playwright test --project=chromium topomojo/tests/
```

The script automatically checks that **Keycloak** and the **target application** are reachable before running tests. Use `--no-check` to skip these checks.

By default the number of parallel workers comes from `playwright.config.ts` (2 on CI, 4 locally). Use `--workers <n>` to override it per run — accepting either a count (`4`) or a percentage of CPU cores (`50%`). The flag is ignored for the interactive `ui` and `debug` modes, which Playwright always runs with a single worker. Note that tests share a single Crucible stack, so raising the worker count increases concurrent load on Keycloak and the apps and can surface auth/timing flakiness.

Most authenticated specs run once per theme, under describe blocks titled `light theme › ...` and `dark theme › ...`. Use `--theme light|dark` to run just one of those variants; it works by excluding the other theme's titles (`--grep-invert`), so tests that aren't theme-parameterized (e.g. Gameboard, Moodle, TopoMojo) still run. It combines with `--filter` and with every command, including `quick`, `ui`, `headed` and `debug`.

**Note:** Real test titles use ` › ` as the separator and may contain smart quotes. The CI lists below use ` > ` (with spaces around it) and straight quotes only, for easier editing and pasting. CI matches entries to tests regardless of which form the real title uses.

**Supported applications:** `alloy`, `blueprint`, `caster`, `cite`, `gallery`, `gameboard`, `keycloak`, `moodle`, `player`, `steamfitter`, `topomojo`

## CI

End-to-end tests run automatically in GitHub Actions on pull requests, pushes to main, and on a weekly schedule.

### When Tests Run

- **Pull requests to main** — only specs affected by changed files
- **Pushes to main** — only specs affected by the pushed commits
- **Weekly schedule** (Mondays at 06:00 UTC) — the full suite for all apps
- **Weekly WebKit run** (Mondays at 08:00 UTC, or a manual dispatch of the `E2E WebKit` workflow) — the full suite for all apps on WebKit, Safari's engine, with reduced motion on (a few specs turn it off), so it mostly doesn't cover dialog animations. It reports in its job summaries only: it never blocks a PR or opens issues. It shares `ci/known-failures.json` with Chromium, so remove an entry only when it passes on Chromium too. Every other run uses Chromium
- **Manual dispatch** — the full suite, optionally filtered to specific apps. A dispatch on `main` also opens, updates and closes regression issues, the same as the weekly run; a dispatch from any other branch reports in its job summary only

The planner analyzes the git diff to determine which specs need to run. A change to shared code (fixtures, helpers, or configuration) triggers tests for every app that imports it. When no specs are affected (e.g., a docs-only PR), the workflow completes successfully without running any tests.

### Matrix Strategy

CI runs one job per application, never the full stack on a single runner. Each job provisions only the services that app's tests need: its UI and API, the UIs and APIs of the apps its tests reach into (for example, the Console slice also starts Player and the VM API and UI), and shared infrastructure (Keycloak, Postgres). `ci/slices.json` lists each slice. This keeps jobs fast and isolated — a Blueprint failure does not block Player.

### Job Summaries

Each app job uploads a markdown summary showing:

- Which image digests were pulled and tested (`:main` tags from Docker Hub)
- Test results grouped by passing, known failures, and unexpected failures
- Suggestions for updating `ci/known-failures.json` when a listed test now passes

The `E2E Result` job aggregates these and serves as the single required check. It passes when all app jobs succeed or are skipped (no affected specs), and fails otherwise.

### Regression Issues

Weekly runs (and manual dispatches on `main`) that find new failures automatically open or update GitHub issues to notify `@cmu-sei/crucible-code-owners`. A failure is confirmed by rerunning just the failing specs; only tests that fail both times become a regression. When an app's suite does not run at all (the stack fails to start, global setup throws, or the job leaves no evaluation), CI opens or updates the same issue with a "suite did not run" body and the error messages. Each app gets one issue (labeled `e2e-regression`), and the issue body shows which `:main` image digests changed since the last clean weekly run. The issue closes automatically when the app runs clean again; a run in which the suite did not run never closes it.

The job summary of the `Report regressions` job says, per app, whether new failures did not reproduce, whether the confirming rerun crashed (the failures stay unconfirmed and no issue is filed), or whether the suite did not run.

### Service Restart on Stall

If a service with an HTTP readiness probe (Keycloak, APIs, UIs, topomojo-api, gameboard-api) is running but not ready for 90 seconds (configurable via `WAIT_STALL_RESTART_SECONDS`), `wait.sh` restarts it once and continues polling within the overall timeout. This handles transient startup stalls without extending the timeout. Set `WAIT_STALL_RESTART_SECONDS=0` to disable restarts. Services that rely only on container healthchecks (postgres, keycloak-config) are never restarted.

### Reproduce a CI failure locally

The CI stack runs anywhere with Docker and a [crucible-development](https://github.com/cmu-sei/crucible-development) checkout, without the devcontainer or Aspire:

```bash
ci/stack/prepare.sh /path/to/crucible-development   # certificates, realm, UI settings
ci/stack/up.sh <app>                                 # pull and start that app's slice
CRUCIBLE_TARGET=ci CI=true CRUCIBLE_BROWSERS=chromium npx playwright test <app>/tests/...
docker compose -f ci/stack/compose.yaml down -v      # stop the stack and drop its volumes
```

Use the same spec paths the job ran (its summary lists them), or `<app>/tests/` for the whole app.

### Known Failures vs. Skip Lists

Two JSON files control CI behavior for tests that are expected to fail or cannot run. Both are keyed by spec file and full test title, and a test is never on both.

- **`ci/known-failures.json`**: tests known to be broken, because of an app bug or because the test has not yet been updated for the `:main` apps. They **still run in CI**, and their failures do not block the workflow.
- **`ci/skip-in-ci.json`**: tests that are fine but need infrastructure CI does not provide. They are **never started in CI**.

#### `ci/known-failures.json`

Each entry includes:

- `file`: the spec file path relative to the repo root
- `title`: the full test title, including `describe` block prefixes, joined with ` > ` (note: ` > ` with spaces, not ` › `); use straight quotes only (`'` and `"`), not smart quotes
- `reason`: what is broken, starting with its category: `App bug:`, `Test out of date with :main:`, or `Test bug:`. If the failure only happens in some runs, follow the category with `Intermittent.`, for example `App bug: Intermittent. <what is broken>.` An intermittent entry that passes in one run is expected to keep its entry, so leave it in place even when the now-passing comment lists it.
- `tracking` (optional): a link to the issue or PR that tracks the fix
- `added`: the date the entry was added (`YYYY-MM-DD`)

When a known failure starts passing, CI leaves a sticky comment on the PR reminding you to remove the entry. The comment lists all now-passing tests grouped by app, shows the reason and tracking link from each list entry, and includes a JSON block with the exact entries to delete. CI never edits the list itself — you must remove the entries manually. On the next run after removal in which every app job succeeds, the comment updates to indicate the issue is resolved; a failed or cancelled run leaves it as it is. Fork PRs and non-PR runs do not post comments; those runs report now-passing tests only in the job summary.

To add a known failure:

1. Confirm the test is broken by an app bug, by an app change the test has not caught up with, or by a bug in the test itself (not missing CI infrastructure)
2. Add an entry to `ci/known-failures.json` with the exact spec path and title, and a `reason` that starts with its category
3. Link the issue or PR that tracks the fix in `tracking`, when one exists

#### `ci/skip-in-ci.json`

Each entry includes `file`, `title` (or `*` when every test in the file needs the infrastructure), `reason`, `added`, and `requires`: the infrastructure the test needs. `requires` is one of:

- `terraform`: Caster Terraform plan/apply, or installed Terraform versions
- `gitea`: Caster's Gitea module source
- `hypervisor`: a vSphere or Proxmox hypervisor behind the VM API
- `vm-console`: live VM console connections
- `gameboard-deploy`: Gameboard challenge deployment through TopoMojo
- `moodle`: Moodle and its plugins (`docker exec`, plugin sources)
- `angular-dev-build`: Angular development-build debug APIs (the `:main` images are production builds)
- `xapi-lrs`: an xAPI learning record store

Adding that infrastructure to CI later means removing the entries that name it.

To add a skip entry:

1. Confirm the test needs infrastructure unavailable in GitHub Actions, and that it passes where that infrastructure exists (not an app bug)
2. Add an entry to `ci/skip-in-ci.json` with the exact spec path, title, and `requires` value; add a new `requires` value to `VALID_REQUIRES` in `scripts/lib/ci-results.mjs` only for a new kind of gap
3. Never add an entry to both lists — a test is either skipped or allowed to fail, never both

### Validation

The `validate.yml` workflow runs static checks on every PR:

- TypeScript type checking
- Test discovery (ensure all specs are discoverable and have no syntax errors)
- Self-checks for the skip list, known failures, and planner logic
- Actionlint on workflow files
- Docker Compose config validation

These checks catch common mistakes (typos, missing imports, unreachable tests) before the full suite runs.

## Configuring Service URLs

Service URLs live in env files at the root of this repository. The suite supports two deployment topologies and selects between them via the `CRUCIBLE_TARGET` environment variable (or the `--target` flag on `run-tests.sh`):

| `CRUCIBLE_TARGET` | File loaded     | Use when…                                                                |
|-------------------|-----------------|--------------------------------------------------------------------------|
| _(unset)_         | `.env`          | You want today's behavior — whatever you have configured locally.        |
| `aspire`          | `.env.aspire`   | Crucible is running via .NET Aspire (each app on its own `localhost:<port>`). |
| `minikube`        | `.env.minikube` | Crucible is running in Minikube via Helm (single ingress host).          |

`.env.local` (gitignored) is loaded last — use it to override individual values without editing the tracked profile files. Shell-exported vars beat all of the above.

```bash
# One-off
CRUCIBLE_TARGET=minikube ./run-tests.sh blueprint

# Same thing via the flag
./run-tests.sh blueprint --target minikube

# Aspire (the default; equivalent to today)
./run-tests.sh blueprint --target aspire

# Set for the whole shell
export CRUCIBLE_TARGET=minikube
./run-tests.sh all
```

If you copy `.env.minikube` to `.env.local`, you can edit a single override (e.g. a custom ingress host) without touching the tracked file:

```bash
# .env.local
CRUCIBLE_HOST=mycluster.example.com
KEYCLOAK_URL=https://mycluster.example.com/keycloak
# …only the keys you want to override
```

### Minikube caveats

- The Aspire dashboard does not exist under Minikube; `Services.AspireDashboard` is empty in that profile.
- **Every seeded spec needs a seeding client that this realm has.** `player-helpers.ts` gets its token from `player.vm.api`, which is in the Aspire dev realm and *not* in the helm realm — that one ships `player.ui`, `player.vm.ui`, `player.vm.console.ui`, `player.vm.swagger`, `player.vm.admin` and `player.vm.webhooks`. Left alone, every `beforeAll` that seeds a view fails with a 401 on the token request (which names this cause in the error). Set `PLAYER_SEEDING_CLIENT_ID` to a client that allows a direct access grant and carries both the `player` and `player-vm` audiences, and `PLAYER_SEEDING_SCOPE` if its scopes are named differently. This affects `player/`, `playerVm/`, `console/` and `steamfitter/`.
- `gameboard/db-helpers.ts` uses `docker inspect crucible-postgres` to read the DB password. Under Minikube that container does not exist — set `CRUCIBLE_POSTGRES_PASSWORD` and port-forward `5432` to the in-cluster `crucible-infra-postgresql-rw` service, or skip the affected scoreboard tests.
- A handful of tests still hardcode `localhost:4xxx` / `localhost:8443` regex matchers (mostly under `player/tests/`). They do not pass against Minikube without per-test fixes — convert them to `Services.X.UI` if you need them green.
- `playerVm/tests/contract/` reads the sibling application repositories (`player/vm.api`, `player/vm.ui`, `player/console.ui`) rather than a running service, and skips when they are not checked out. Point `CRUCIBLE_SOURCE_ROOT` at the directory holding them if they are somewhere other than this repo's parent; setting it (or `CRUCIBLE_REQUIRE_CONTRACTS=1`) also turns those skips into failures, which is what a pipeline that does check them out should do. Note that `CI=1` deliberately does *not* — a job cloning only this repo cannot satisfy them. The one exception is `openapi-surface.spec.ts`, which compares the checked-in client against the document the VM API is *serving* (`/swagger/v1/swagger.json`, the same one `npm run swagger:gen` is pointed at) because `vm.api` no longer publishes a snapshot of it. Those tests need the VM API up and are a `requirePrecondition` skip when nothing answers, so `CI=1` does escalate them.
- `playerVm/tests/callback/` subscribes the Player API to view events, which means the Player API — not the test runner — has to be able to reach the VM API's `/api/callback`. It builds that address from `PLAYERVM_API_URL`, which is right when both are local processes and is the ingress address under Minikube; set `PLAYERVM_CALLBACK_URL` to the in-cluster service address if the API cannot call back through the ingress. It also reads the callback client's secret from Keycloak, so it needs working `KEYCLOAK_ADMIN_USER`/`KEYCLOAK_ADMIN_PASSWORD` credentials, or `PLAYERVM_WEBHOOK_CLIENT_SECRET` set directly.

## Directory Structure

```
crucible-tests/
├── .env                       # Service URLs (single source of truth)
├── playwright.config.ts       # Global Playwright config
├── shared-fixtures.ts         # Shared auth helpers and service URL map
├── package.json
├── setup.sh                   # Manual setup (if needed outside the dev container)
├── run-tests.sh               # Test runner with app targeting
├── seed.spec.ts               # Seed template for agent test generation
└── {app}/                     # Per-application test directory
    ├── {app}-test-plan.md     # Test plan documentation
    ├── fixtures.ts            # App-specific auth fixtures (optional)
    └── tests/
        └── {feature}/
            └── {scenario}.spec.ts
```

**Applications:** alloy, blueprint, caster, cite, gallery, gameboard, keycloak, moodle, player, steamfitter, topomojo

## Writing Tests

### Authentication

All Crucible apps authenticate through Keycloak. Use the shared fixtures:

```typescript
import { test, expect } from '@playwright/test';
import { Services, authenticateWithKeycloak } from '../shared-fixtures';

test('should access application', async ({ page }) => {
  await authenticateWithKeycloak(page, Services.Blueprint.UI);
  await expect(page).toHaveURL(new RegExp(Services.Blueprint.UI));
});
```

Default credentials: `admin` / `admin`

### App-Specific Fixtures

Each app can extend shared fixtures with an authenticated page:

```typescript
// {app}/fixtures.ts
import { test as base } from '@playwright/test';
import { Services, authenticateWithKeycloak } from '../shared-fixtures';

export const test = base.extend({
  authenticatedPage: async ({ page }, use) => {
    await authenticateWithKeycloak(page, Services.MyApp.UI);
    await use(page);
  },
});

export { expect } from '@playwright/test';
```

### Test Organization

- Each app has a test plan (`{app}-test-plan.md`) that guides what tests to write
- Group tests by feature in subdirectories under `tests/`
- Keep tests independent — they should not depend on each other
- Use `Services` from `shared-fixtures.ts` for all URLs (never hardcode ports)

## Adding Tests for a New Application

1. Add service URLs to `.env` (e.g., `MYAPP_UI_URL=http://localhost:XXXX`)
2. Add the corresponding `process.env` entry in `shared-fixtures.ts`
3. Create the app directory: `mkdir -p {app}/tests`
4. Write a test plan: `{app}/{app}-test-plan.md`
5. Create `{app}/fixtures.ts` with an app-specific auth fixture (optional)
6. Add feature directories and spec files following the test plan

**Note:** Authentication is handled by `authenticateWithKeycloak()` in `shared-fixtures.ts`, which works for all apps. No need to create per-app auth setup files.

## Running the Blueprint suite

The whole Blueprint suite runs at `--workers 2`. The `admin-inject-types-and-catalogs` specs
serialize themselves behind a shared lock (`acquireAdminCatalogLock` in
`blueprint/test-helpers.ts`) because those admin pages are not safe to exercise concurrently.
Deleting an inject type also cascade-deletes every catalog that references it, so each spec
selects the inject type it created itself and seeds under `tempBlueprintName()` rather than
binding to whichever `mat-option` happens to be first.

Note that **concurrent Blueprint suite runs against one stack will sabotage each other**: the
`globalTeardown` purge deletes every row whose name matches the `tempBlueprintName()` shape,
including another in-flight run's fixtures. Run the suite once at a time.

## Troubleshooting

- **Services not running** — Start Aspire first via a VS Code launch profile or `aspire run`
- **Auth failures** — Verify Keycloak is running at the URL configured in `.env` (ignore cert warning)
- **Timeouts** — Check the Aspire dashboard for service health (URL in `.env`)
- **Wrong URLs** — Edit `.env` to match your environment; all scripts and fixtures read from it
- **Browser issues** — Run `npx playwright install --force` to reinstall browsers
