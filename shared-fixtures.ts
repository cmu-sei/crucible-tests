// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

import { test as playwrightBase, expect as baseExpect, Browser, BrowserContext, Page, Locator } from '@playwright/test';
import { loadCrucibleEnv } from './load-env';
import { refreshAppAuthState, savedSessionState, stateMtime } from './auth-state';

// Load environment based on CRUCIBLE_TARGET (aspire | minikube). Defaults to .env.
loadCrucibleEnv();

/**
 * Shared fixtures for all Crucible applications
 * Provides common authentication helpers and service URL constants
 */

/**
 * Crucible service URLs
 * Values are read from the .env file at the root of crucible-tests.
 * Edit that file to change URLs for your environment.
 */
export const Services = {
  AspireDashboard: process.env.ASPIRE_DASHBOARD_URL || 'http://localhost:18888',
  Keycloak: process.env.KEYCLOAK_URL || 'https://localhost:8443',
  KeycloakRealm: process.env.KEYCLOAK_REALM_URL || 'https://localhost:8443/realms/crucible',
  Player: {
    UI: process.env.PLAYER_UI_URL || 'http://localhost:4301',
    API: process.env.PLAYER_API_URL || 'http://localhost:4300',
  },
  PlayerVM: {
    UI: process.env.PLAYERVM_UI_URL || 'http://localhost:4303',
    API: process.env.PLAYERVM_API_URL || 'http://localhost:4302',
  },
  Console: {
    UI: process.env.CONSOLE_UI_URL || 'http://localhost:4305',
  },
  Caster: {
    UI: process.env.CASTER_UI_URL || 'http://localhost:4310',
    API: process.env.CASTER_API_URL || 'http://localhost:4309',
    // Gitea serving Caster's module source. Empty when the target has none (minikube).
    ModuleSourceGitea: process.env.GITEA_URL ?? '',
  },
  Alloy: {
    UI: process.env.ALLOY_UI_URL || 'http://localhost:4403',
    API: process.env.ALLOY_API_URL || 'http://localhost:4402',
  },
  TopoMojo: {
    UI: process.env.TOPOMOJO_UI_URL || 'http://localhost:4201',
    API: process.env.TOPOMOJO_API_URL || 'http://localhost:5000',
  },
  Steamfitter: {
    UI: process.env.STEAMFITTER_UI_URL || 'http://localhost:4401',
    API: process.env.STEAMFITTER_API_URL || 'http://localhost:4400',
  },
  Cite: {
    UI: process.env.CITE_UI_URL || 'http://localhost:4721',
    API: process.env.CITE_API_URL || 'http://localhost:4720',
  },
  Gallery: {
    UI: process.env.GALLERY_UI_URL || 'http://localhost:4723',
    API: process.env.GALLERY_API_URL || 'http://localhost:4722',
  },
  Blueprint: {
    UI: process.env.BLUEPRINT_UI_URL || 'http://localhost:4725',
    API: process.env.BLUEPRINT_API_URL || 'http://localhost:4724',
  },
  Gameboard: {
    UI: process.env.GAMEBOARD_UI_URL || 'http://localhost:4202',
    API: process.env.GAMEBOARD_API_URL || 'http://localhost:5002',
  },
  Moodle: process.env.MOODLE_URL || 'http://localhost:8081',
  Lrsql: process.env.LRSQL_URL || 'http://localhost:9274',
  Misp: process.env.MISP_URL || 'https://localhost:8444',
};

/**
 * Build the OIDC sessionStorage key the SPA uses to persist its token.
 *
 * The Angular `oidc-client-ts` library writes one entry per (authority,
 * clientId) pair under the key:
 *
 *   oidc.user:<authority>:<clientId>
 *
 * where `<authority>` is the Keycloak realm URL. Using this helper keeps the
 * key correct under both Aspire (`https://localhost:8443/realms/crucible`)
 * and Minikube (`https://crucible/keycloak/realms/crucible`).
 */
export function oidcStorageKey(clientId: string): string {
  const authority = Services.KeycloakRealm.replace(/\/$/, '');
  return `oidc.user:${authority}:${clientId}`;
}

/**
 * Wait until ANY of the supplied locators is visible and return which one won —
 * a cancellation-safe replacement for `Promise.race([a.waitFor(), b.waitFor()])`.
 *
 * Why this exists: `Promise.race` over `locator.waitFor()` resolves as soon as the
 * first wait settles, but it does NOT cancel the losers. Each losing `waitFor`
 * keeps running until its own timeout (often 15–20s), burning wall-clock in the
 * background and then throwing an unhandled rejection. When a test races "app
 * shell vs. Keycloak login form" on every navigation, that orphaned wait was the
 * single largest cost in the CITE suite (~15s × 62 admin navigations).
 *
 * This polls `isVisible()` (a cheap, instant, non-throwing check) on each candidate
 * in turn, so there is nothing left running once one matches. The first candidate
 * to be visible on a given tick wins; ties break by array order, so list the
 * "expected/fast" outcome first.
 *
 * App-agnostic by design: callers pass their own labelled locators, so any app's
 * fixture (CITE today; TopoMojo/Player/Gallery in future PRs) can use it to
 * collapse a navigate→race→login dance without duplicating the orphan-prone race.
 *
 * @param page      - Playwright Page (used for its polling clock)
 * @param candidates - Ordered list of `{ key, locator }`; `key` is returned on match
 * @param options.timeout    - Max wait in ms (default 15000)
 * @param options.pollIntervalMs - Poll cadence in ms (default 150)
 * @returns the `key` of the first visible locator, or `null` if none appears in time
 */
export async function waitForFirstVisible<K extends string>(
  page: Page,
  candidates: Array<{ key: K; locator: Locator }>,
  options: { timeout?: number; pollIntervalMs?: number } = {}
): Promise<K | null> {
  const timeout = options.timeout ?? 15000;
  const pollIntervalMs = options.pollIntervalMs ?? 150;
  const deadline = Date.now() + timeout;

  // Loop until one candidate is visible or the deadline passes. `isVisible()`
  // returns immediately (no implicit waiting) and never throws on a missing
  // element, so a losing candidate costs nothing once another has won.
  // eslint-disable-next-line no-constant-condition
  while (true) {
    for (const { key, locator } of candidates) {
      if (await locator.isVisible().catch(() => false)) {
        return key;
      }
    }
    if (Date.now() >= deadline) {
      return null;
    }
    // allow-wait-antipattern: poll interval of the multi-locator wait helper itself
    await page.waitForTimeout(pollIntervalMs);
  }
}

/**
 * Navigate to `url` and make sure `app`'s authenticated shell is up.
 *
 * Fast path: the context was created from a valid saved state, so `shell` renders
 * without a Keycloak redirect. Fallback (state missing, expired or rejected): the
 * Keycloak form or app's own login prompt appears, so run `login` and wait for `shell`.
 * When the saved state was rejected (an unauthenticated signal was observed), hand the
 * now-authenticated page to `refreshAppAuthState` so later tests in the run take the
 * fast path again.
 *
 * @param opts.loginPrompt - optional app-specific login control (e.g. TopoMojo's
 *   "Sign in with identity provider" button) that appears on a landing page before
 *   redirecting to Keycloak. When provided, it is checked as a third signal, but is
 *   PROVISIONAL: an app's landing page can render its sign-in control for a moment
 *   while its OIDC client is still validating a restored token. A 'login' winner
 *   triggers a bounded re-wait (loginPromptSettleMs) for the shell or Keycloak form;
 *   only if the prompt persists (null) is it treated as genuinely unauthenticated.
 * @param opts.loginPromptSettleMs - how long to re-wait for shell/keycloak after a
 *   'login' winner to distinguish a flashing landing page from genuine unauthenticated
 *   state (default 5000). This is an event-driven bounded wait, not a sleep: it returns
 *   as soon as the shell or Keycloak form appears.
 * @param opts.restoreSession - replay the saved sessionStorage into the page before
 *   navigating, for apps whose OIDC client keeps its token there (Player, Caster,
 *   Blueprint). Pass `storageState === authStatePath(app)` so contexts that opted
 *   out of the saved state stay clean.
 * @param opts.fromSavedState - the context was created from the saved state
 *   (`storageState === authStatePath(app)`); only then does an unauthenticated signal
 *   trigger a rewrite of the saved state. Omit for contexts that opted out.
 * @param opts.timeout - how long to wait for either signal (default 20000)
 */
export async function ensureAuthenticatedShell(
  page: Page,
  opts: {
    app: string;
    url: string;
    shell: Locator;
    login: (page: Page) => Promise<void>;
    loginPrompt?: Locator;
    loginPromptSettleMs?: number;
    timeout?: number;
    restoreSession?: boolean;
    fromSavedState?: boolean;
  },
): Promise<void> {
  if (opts.restoreSession) {
    const entries = savedSessionState(opts.app);
    if (entries.length > 0) {
      await page.addInitScript((saved: Array<[string, string]>) => {
        for (const [key, value] of saved) sessionStorage.setItem(key, value);
      }, entries);
    }
  }

  await page.goto(opts.url, { waitUntil: 'domcontentloaded' });
  // Capture the saved-state mtime here, before we check which signal appears and
  // before any login. If another worker refreshes the state after this point but
  // before this worker acquires the lock, the "another worker refreshed" check
  // will see the difference and skip the redundant save.
  const stateMtimeBefore = stateMtime(opts.app);
  const keycloakField = page.locator('input[name="username"]');
  const candidates: Array<{ key: 'shell' | 'keycloak' | 'login'; locator: Locator }> = [
    { key: 'shell', locator: opts.shell },
    { key: 'keycloak', locator: keycloakField },
  ];
  if (opts.loginPrompt) {
    candidates.push({ key: 'login', locator: opts.loginPrompt });
  }
  let winner = await waitForFirstVisible(page, candidates, { timeout: opts.timeout ?? 20000 });
  if (winner === 'shell') return;

  // A 'login' winner is PROVISIONAL: the app's landing page can render its sign-in
  // control for a moment while its OIDC client is validating a restored token. Re-wait
  // to distinguish a flashing landing page (shell appears) from genuine unauthenticated
  // state (prompt persists or Keycloak redirect happens).
  if (winner === 'login') {
    const settled = await waitForFirstVisible(
      page,
      [
        { key: 'shell', locator: opts.shell },
        { key: 'keycloak', locator: keycloakField },
      ],
      { timeout: opts.loginPromptSettleMs ?? 5000 },
    );
    if (settled === 'shell') {
      // The restored state was fine; the landing page flashed but auth completed.
      return;
    }
    // settled === 'keycloak' → treat as keycloak winner; settled === null → genuinely unauthenticated
    winner = settled ?? 'login';
  }

  // An unauthenticated signal was confirmed (Keycloak form, or login prompt that
  // persisted), or neither signal appeared (the app is slow or broken — the login
  // below then fails with its own message). Only the positively-observed unauthenticated
  // cases trigger a reactive state refresh; a null winner means we don't know what happened.
  await opts.login(page);
  await opts.shell.waitFor({ state: 'visible', timeout: 30000 });

  // Rewrite the shared saved state only when this context was created from it and
  // an unauthenticated signal was positively observed (Keycloak or persisted login prompt).
  // A context that opted out (empty storageState) may be signed in as someone else,
  // and a null winner (timeout) says nothing about whether the state was rejected.
  if ((winner === 'keycloak' || winner === 'login') && opts.fromSavedState) {
    try {
      await refreshAppAuthState(opts.app, page.context().browser() ?? undefined, { from: page, reason: 'reactive', since: stateMtimeBefore });
    } catch (error) {
      console.warn(`[auth-state] could not save refreshed ${opts.app} state: ${error}`);
    }
  }
}

/**
 * Best-effort wait for a network response whose URL contains `urlSubstring`,
 * without over-constraining on status and without the silent full-timeout cost of
 * a bare `page.waitForResponse(...).catch(() => {})`.
 *
 * Two problems with the pattern this replaces:
 *   await page.waitForResponse(r => r.url().includes(x) && r.status() === 200,
 *                              { timeout: 15000 }).catch(() => {});
 *   1. The `status() === 200` predicate means a 204/304/already-fired response
 *      never matches, so the wait burns the FULL timeout every time and the
 *      `.catch` hides it (180s on one CITE line alone).
 *   2. A long timeout on a swallowed wait is pure dead time when it doesn't match.
 *
 * This matches on URL substring only (any status counts as "the call happened"),
 * defaults to a short timeout, and resolves to a boolean instead of throwing —
 * so callers can branch on it but a miss costs at most `timeout` ms, not 15s.
 * App-agnostic: any app can use it to settle a list/detail load before asserting.
 *
 * @param page - Playwright Page
 * @param urlSubstring - substring the response URL must contain (e.g. '/api/scoringmodels')
 * @param options.timeout - max wait in ms (default 5000)
 * @param options.predicate - optional extra filter on the response
 * @returns true if a matching response arrived within the window, false otherwise
 */
export async function settleForResponse(
  page: Page,
  urlSubstring: string,
  options: { timeout?: number; predicate?: (url: string) => boolean } = {}
): Promise<boolean> {
  const timeout = options.timeout ?? 5000;
  return page
    .waitForResponse(
      (response) => {
        const url = response.url();
        return url.includes(urlSubstring) && (options.predicate ? options.predicate(url) : true);
      },
      { timeout }
    )
    .then(() => true)
    .catch(() => false);
}

/**
 * Build a `RegExp` that matches any URL beginning with `serviceUrl`.
 *
 * Tests historically wrote things like `expect(page).toHaveURL(/localhost:4301/)`
 * to mean "we landed on the Player UI." That worked under the Aspire topology
 * because each app had a unique `localhost:<port>`, but breaks under Minikube
 * where every app shares `https://crucible/...` and is distinguished only by
 * its path prefix. Use this helper so the same assertion adapts to either:
 *
 *   await expect(page).toHaveURL(serviceUrlPattern(Services.Player.UI));
 *
 * The pattern matches `<host><pathPrefix>` followed by either end-of-string
 * or a path separator (`/`, `?`, `#`), so `Services.Player.UI` (Minikube
 * value `https://crucible/player`) does not also match `/playerVm` or
 * `/playground`.
 */
export function serviceUrlPattern(serviceUrl: string): RegExp {
  const u = new URL(serviceUrl);
  const prefix = u.host + u.pathname.replace(/\/$/, '');
  // Escape regex metacharacters in host/path.
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(escaped + '(?:[/?#]|$)');
}

/**
 * Returns true when `url` looks like a Keycloak page.
 *
 * Works for both deployment topologies:
 *   - Aspire:   app and Keycloak are on different hosts (host comparison wins).
 *   - Minikube: app and Keycloak share the host but Keycloak lives under a
 *               path prefix (e.g. /keycloak), so we fall back to path checks.
 */
export function isKeycloakUrl(url: URL | string): boolean {
  const u = typeof url === 'string' ? new URL(url) : url;
  const keycloak = new URL(Services.Keycloak);
  if (u.host === keycloak.host && u.pathname.startsWith(keycloak.pathname.replace(/\/$/, '') || '/')) {
    // Same host AND under Keycloak's path prefix.
    if (keycloak.pathname && keycloak.pathname !== '/') return true;
    // No path prefix (Aspire): fall through to other signals.
  }
  // Path-based fallbacks that hold regardless of topology.
  if (u.pathname.includes('/realms/')) return true;
  if (u.pathname.includes('/protocol/openid-connect/')) return true;
  return false;
}

/**
 * Per-page positive "signed in" signal consulted by `authenticateWithKeycloak`.
 *
 * The helper is app-agnostic, so when the page renders app content without a
 * Keycloak redirect it has no positive signal for "authenticated" and must fall
 * back to a 15 s negative wait for a redirect that may never come. An app whose
 * fixture starts tests from a saved, authenticated state (Alloy) registers its
 * authenticated shell here from its `page` fixture, so the helper can instead wait
 * for the first of that shell or the Keycloak login form. Pages with no
 * registration keep the original behaviour.
 */
const authenticatedSignals = new WeakMap<Page, Locator>();

export function setAuthenticatedSignal(page: Page, signal: Locator): void {
  authenticatedSignals.set(page, signal);
}

/**
 * Cap on each slow step of `authenticateWithKeycloak` (the app navigation, and the
 * wait for the Keycloak form or app content). A single stuck step fails with the
 * helper's own message well inside the 120 s per-test timeout. Navigation, the
 * login-form wait and the 30 s redirect back can still add up to more than 120 s
 * when all three are slow; the test timeout is then what fires.
 */
const AUTH_STEP_TIMEOUT_MS = 45_000;

/**
 * Generic Keycloak authentication helper
 * @param page - Playwright Page object
 * @param appUrl - The application URL to authenticate with
 * @param username - Keycloak username (default: 'admin')
 * @param password - Keycloak password (default: 'admin')
 */
export async function authenticateWithKeycloak(
  page: Page,
  appUrl: string,
  username: string = 'admin',
  password: string = 'admin'
): Promise<void> {
  console.log(`Authenticating with Keycloak for ${appUrl}...`);

  // Helper to perform Keycloak login and wait for redirect back to app
  const keycloakLogin = async () => {
    console.log(`Keycloak login page detected, logging in...`);
    await page.fill('input[name="username"]', username);
    await page.fill('input[name="password"]', password);
    await page.locator('button:has-text("Sign In"), input[type="submit"]').first().click();
    // Wait for redirect back to the app. Under minikube the app and Keycloak
    // share a host, so a host-only check returns true immediately — instead,
    // wait for a URL that is NOT a Keycloak page.
    const appHost = new URL(appUrl).host;
    await page.waitForURL((url) => url.host === appHost && !isKeycloakUrl(url), { timeout: 30000 });
  };

  // Navigate to the app
  console.log(`Navigating to ${appUrl}...`);
  let response;
  try {
    response = await page.goto(appUrl, { timeout: AUTH_STEP_TIMEOUT_MS, waitUntil: 'domcontentloaded' });
    console.log(`Navigation response: ${response?.status()} - ${response?.url()}`);
    console.log(`Current URL after navigation: ${page.url()}`);
  } catch (navigationError: any) {
    console.error(`Navigation failed: ${navigationError.message}`);
    throw new Error(`Failed to navigate to ${appUrl}: ${navigationError.message}`);
  }

  // Check if we got redirected to Keycloak immediately
  const currentUrl = page.url();
  const isOnKeycloak = isKeycloakUrl(currentUrl);

  if (isOnKeycloak) {
    console.log(`Redirected to Keycloak at ${currentUrl}`);
    // Wait for the Keycloak login form to appear
    await page.waitForSelector('input[name="username"]', { timeout: AUTH_STEP_TIMEOUT_MS });
    await keycloakLogin();
  } else {
    // Still on app URL - wait for either:
    // 1. App content to appear (already authenticated)
    // 2. Redirect to Keycloak (needs authentication)
    console.log(`Still on app URL, waiting for content or Keycloak redirect...`);

    // Set up listeners for URL changes
    let redirectedToKeycloak = false;
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) {
        const url = frame.url();
        if (isKeycloakUrl(url)) {
          console.log(`Detected redirect to Keycloak: ${url}`);
          redirectedToKeycloak = true;
        }
      }
    });

    // The Angular OIDC client may redirect to Keycloak asynchronously.
    // Race: wait for either the Keycloak username field OR the app to render content.
    const keycloakField = page.locator('input[name="username"]');
    const appContent = page.locator('app-root, [class*="topbar"], mat-toolbar, [class*="dashboard"], nav, header, [role="banner"], [role="navigation"]');

    try {
      // Wait up to AUTH_STEP_TIMEOUT_MS for one of these to appear (apps can take time to redirect to Keycloak).
      // Use the cancellation-safe helper instead of `Promise.race` of two waitFor()s: the loser of a
      // race is never cancelled and would keep running to its 3-minute timeout in the background.
      const winner = await waitForFirstVisible(
        page,
        [
          { key: 'keycloak', locator: keycloakField },
          { key: 'app', locator: appContent.first() },
        ],
        { timeout: AUTH_STEP_TIMEOUT_MS }
      );

      if (winner === null) {
        // Fall through to the catch's diagnostics: neither appeared in the window.
        throw new Error('Neither Keycloak login form nor app content became visible');
      }

      if (winner === 'keycloak') {
        console.log(`Keycloak login form appeared`);
        await keycloakLogin();
      } else {
        console.log(`App content appeared - checking if OIDC will redirect...`);
        const authenticatedSignal = authenticatedSignals.get(page);
        if (authenticatedSignal) {
          // Event-driven: the app registered a positive authenticated signal, so wait for
          // the first of it or the Keycloak form instead of a fixed negative window.
          const settled = await waitForFirstVisible(
            page,
            [
              { key: 'shell', locator: authenticatedSignal },
              { key: 'keycloak', locator: keycloakField },
            ],
            { timeout: 30000 }
          );
          if (settled === null) {
            throw new Error('Neither the authenticated shell nor the Keycloak login form became visible');
          }
          if (settled === 'keycloak') {
            console.log(`OIDC initiated redirect to Keycloak after app content appeared`);
            await keycloakLogin();
          } else {
            console.log(`Authenticated shell visible - already authenticated`);
          }
        } else {
          // App content is visible, but the Angular OIDC client may still be initializing.
          // Wait to see if it redirects to Keycloak (this happens if there's no valid token).
          // We'll wait for up to 15 seconds for either:
          // 1. A redirect to Keycloak to start (URL changes to include :8443 or /realms/crucible)
          // 2. The wait to timeout (meaning we're stable and authenticated)
          await page.waitForURL((url) => isKeycloakUrl(url), { timeout: 15000, waitUntil: 'commit' }).catch(() => {});
          // Outside that catch, so a login that fails is not reported as already authenticated.
          if (isKeycloakUrl(page.url())) {
            console.log(`OIDC initiated redirect to Keycloak after app content appeared`);
            // Now wait for Keycloak login form
            await keycloakField.waitFor({ state: 'visible', timeout: 30000 });
            await keycloakLogin();
          } else {
            // No redirect happened - we're already authenticated
            console.log(`No redirect occurred - already authenticated`);
          }
        }
      }
    } catch (error: any) {
      console.error(`Timeout waiting for Keycloak or app content. Current URL: ${page.url()}`);
      console.error(`Error: ${error.message}`);
      // Try to get page content for debugging
      const bodyText = await page.locator('body').textContent().catch(() => 'Could not get body text');
      console.error(`Page body (first 500 chars): ${bodyText?.substring(0, 500)}`);
      // Get page title
      const title = await page.title().catch(() => 'Could not get title');
      console.error(`Page title: ${title}`);
      // Check if there are any visible elements
      const visibleElements = await page.locator('body *').count().catch(() => 0);
      console.error(`Visible elements in body: ${visibleElements}`);

      throw new Error(
        `Timeout waiting for either Keycloak login page or app content at ${appUrl}. ` +
        `Current URL: ${page.url()}. The app may not be running or may have redirected to an unexpected page. Cause: ${error.message}`
      );
    }
  }

  await page.waitForLoadState('domcontentloaded', { timeout: 30000 });

  // After Keycloak login, Angular apps may redirect to /auth-callback then back to the main page.
  // Wait for this to complete to ensure authentication is fully stabilized.
  const finalUrl = page.url();
  if (finalUrl.includes('/auth-callback')) {
    console.log(`On auth-callback page, waiting for redirect to complete...`);
    const appHost = new URL(appUrl).host;
    await page.waitForURL((url) => url.host === appHost && !url.pathname.includes('/auth-callback'), {
      timeout: 30000
    });
    await page.waitForLoadState('domcontentloaded', { timeout: 30000 });
    console.log(`Auth callback redirect completed, now at ${page.url()}`);
  }

  console.log(`Successfully authenticated and returned to ${appUrl}`);
}

/**
 * Wait for Aspire services to be healthy
 * @param page - Playwright Page object
 * @param requiredServices - Array of service names to check (default: ['keycloak', 'postgres'])
 */
export async function waitForAspireServices(
  page: Page,
  requiredServices: string[] = ['keycloak', 'postgres']
): Promise<void> {
  // Navigate to Aspire dashboard
  await page.goto(Services.AspireDashboard);

  // Wait for dashboard to load
  await page.waitForSelector('[data-resource-name]', { timeout: 30000 });

  // Check that required services are running
  for (const service of requiredServices) {
    const serviceRow = page.locator(`[data-resource-name="${service}"]`);
    await baseExpect(serviceRow).toBeVisible({ timeout: 60000 });

    // Check for "Running" or "Healthy" state
    const stateCell = serviceRow.locator('[data-state]');
    await baseExpect(stateCell).toHaveAttribute('data-state', /Running|Healthy/i, { timeout: 60000 });
  }
}

/**
 * Check if a service is available at the specified URL
 * Useful for health checks before running tests
 * @param page - Playwright Page object
 * @param url - Service URL to check
 */
export async function checkServiceHealth(page: Page, url: string): Promise<boolean> {
  try {
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 5000 });
    return response?.ok() || false;
  } catch {
    return false;
  }
}

/**
 * True when a test that cannot meet its preconditions must fail instead of
 * skipping. Set automatically under CI; `CRUCIBLE_STRICT=1` turns it on locally.
 */
export const strictPreconditions =
  !!process.env.CI || ['1', 'true'].includes((process.env.CRUCIBLE_STRICT ?? '').toLowerCase());

/**
 * Gate a test on a precondition the *environment* owns, without turning a broken
 * environment into a passing run.
 *
 * The pattern this replaces is `test.skip(!thing, 'no thing available')`. Locally
 * that is helpful — a developer running one app's specs against a partial stack
 * doesn't want a wall of red for services they never started. Under CI it is a
 * false green: the whole stack is supposed to be up, so "no thing available"
 * means something is wrong, and the run reports success while asserting nothing.
 *
 * So: skip when running locally, throw when running under CI (or with
 * `CRUCIBLE_STRICT=1`, which is how you reproduce a CI verdict on your machine).
 *
 * Use this only for preconditions a test genuinely cannot create — an optional
 * service being reachable, a capability the deployment may not have. A
 * precondition the test could seed itself should be seeded, not gated: see
 * `player-helpers.ts` and `playerVm/vm-helpers.ts`.
 *
 * @param condition - the precondition; falsy means "not met"
 * @param reason - what is missing and why the test needs it
 */
export function requirePrecondition(condition: unknown, reason: string): void {
  if (condition) {
    return;
  }

  if (strictPreconditions) {
    throw new Error(
      `Precondition not met: ${reason}\n` +
        'Failing rather than skipping because CRUCIBLE_STRICT/CI is set, which means the ' +
        'full stack is expected to be running. Start the missing service, or unset ' +
        'CRUCIBLE_STRICT to skip this test locally.'
    );
  }

  // `test.skip()` resolves the running test from the runner's process-wide state,
  // so calling it on the base `test` works from a spec that imports its own
  // app-extended `test`.
  base.skip(true, reason);
}

/**
 * True when the contract specs must run rather than skip: they read the sibling
 * application repositories, so whoever set this is asserting those are checked
 * out. `CRUCIBLE_SOURCE_ROOT` counts as that assertion — pointing the reader at a
 * root is asking for the check.
 */
export const requireAppSourceChecks =
  !!process.env.CRUCIBLE_SOURCE_ROOT ||
  ['1', 'true'].includes((process.env.CRUCIBLE_REQUIRE_CONTRACTS ?? '').toLowerCase());

/**
 * Gate a test on an application repository being checked out next to this one.
 *
 * Deliberately *not* {@link requirePrecondition}, even though it reads the same at
 * the call site. That one escalates under CI because CI means the whole stack is
 * expected to be up — a fair assumption about services, and a false one about
 * sibling checkouts. A CI job that clones only `crucible-tests` has no `vm.api`
 * source and never will, and escalating there would turn the entire contract
 * directory red for a reason no one can fix from inside the job.
 *
 * So the escalation is opt-in instead: skip unless the caller has said the sources
 * are there, via `CRUCIBLE_SOURCE_ROOT` or `CRUCIBLE_REQUIRE_CONTRACTS=1`. A
 * pipeline that does check out the app repos should set one of those, and then a
 * missing contract file fails as it should.
 *
 * @param condition - the precondition; falsy means "not checked out"
 * @param reason - which source is missing and what it is needed for
 */
export function requireAppSources(condition: unknown, reason: string): void {
  if (condition) {
    return;
  }

  if (requireAppSourceChecks) {
    throw new Error(
      `Application source not found: ${reason}\n` +
        'Failing rather than skipping because CRUCIBLE_SOURCE_ROOT or ' +
        'CRUCIBLE_REQUIRE_CONTRACTS is set, which asserts the application repositories are ' +
        'checked out. Check them out beside this repo, point CRUCIBLE_SOURCE_ROOT at the ' +
        'directory holding them, or unset both to skip the contract specs.'
    );
  }

  base.skip(true, reason);
}

/**
 * Keep WebKit able to open the apps' plain-http URLs after it has shown a Keycloak page.
 *
 * Keycloak sends HSTS with its static files whatever the realm's own setting is.
 * WebKit applies HSTS to `localhost` on every port, so once a login page has loaded it
 * upgrades `http://localhost:4310` to https and the navigation fails with a TLS
 * handshake error. Chromium and Firefox don't apply HSTS to localhost.
 */
async function dropKeycloakHsts(context: BrowserContext): Promise<void> {
  // On minikube Keycloak shares its origin with the apps, under its own path.
  const resources = `${Services.Keycloak.replace(/\/$/, '')}/resources/`;
  // A glob, not a function: a function makes every request of the page pass through the test process.
  await context.route(`${resources}**`, async (route) => {
    try {
      const response = await route.fetch();
      const { 'strict-transport-security': _hsts, ...headers } = response.headers();
      await route.fulfill({ response, headers });
    } catch {
      // The page moved on or the test ended while the file was loading.
      await route.abort().catch(() => {});
    }
  });
}

/**
 * Playwright's `test`, which every app's fixtures extend. On WebKit each context,
 * including one a spec opens itself, ignores Keycloak's HSTS.
 */
export const base = playwrightBase.extend<{}, { browser: Browser }>({
  browser: [
    async ({ browser, browserName }, use) => {
      if (browserName === 'webkit') {
        const newContext = browser.newContext.bind(browser);
        browser.newContext = async (options) => {
          const context = await newContext(options);
          await dropKeycloakHsts(context);
          return context;
        };
      }
      await use(browser);
    },
    { scope: 'worker' },
  ],
});

/**
 * Wait for a Material dialog to finish opening, not just to become visible.
 *
 * When its open animation ends, Material moves focus into the dialog: to the
 * cdkFocusInitial Save button, or, because Save starts disabled on a pristine form,
 * to the dialog container itself. A fill() that starts before then loses focus
 * partway through, and in Firefox and WebKit the text never reaches the field, which leaves
 * Save disabled. Once focus is inside the dialog, that move has already happened.
 * @param dialog - The dialog, or the mat-dialog-container that holds it
 * @param timeout - How long to wait for each of visibility and focus
 */
export async function waitForDialogOpen(dialog: Locator, timeout: number = 10000): Promise<void> {
  await baseExpect(dialog).toBeVisible({ timeout });
  await baseExpect
    .poll(
      () => dialog.evaluate(el => (el.closest('mat-dialog-container') ?? el).contains(document.activeElement)),
      { timeout },
    )
    .toBe(true);
}

/**
 * Record the SignalR hub methods `page` invokes, and which of them the hub has answered on a
 * connection that is still open.
 *
 * A page can show its data before it has joined the hub group that sends its live updates:
 * CITE joins the user's team with `switchTeam` after the evaluation has loaded, and Gallery
 * sends `Join` once its connection is up. Waiting on `completed(<that method>)` is
 * the signal that a live update sent from now on reaches the page.
 * Call it before the navigation that opens the hub connection.
 */
export function recordHubInvocations(page: Page): { completed: (target: string) => boolean } {
  const open = new Set<Set<string>>(); // per open socket, the targets the hub has answered
  // Leaving a document closes its sockets, but Playwright may not report those closes.
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) open.clear();
  });
  page.on('websocket', (socket) => {
    const done = new Set<string>();
    open.add(done);
    socket.on('close', () => open.delete(done));
    const invocations = new Map<string, string>(); // invocationId -> target
    const frames = (payload: string | Buffer) =>
      String(payload).split('\u001e').filter(Boolean).flatMap((text) => {
        try { return [JSON.parse(text)]; } catch { return []; }
      });
    socket.on('framesent', (frame) => {
      for (const message of frames(frame.payload)) {
        if (message.type === 1 && message.invocationId) invocations.set(message.invocationId, message.target);
      }
    });
    socket.on('framereceived', (frame) => {
      for (const message of frames(frame.payload)) {
        // A completion with `error` means the hub method threw — not subscribed.
        if (message.type === 3 && message.invocationId && !message.error) {
          const target = invocations.get(message.invocationId);
          if (target) done.add(target);
        }
      }
    });
  });
  return { completed: (target: string) => [...open].some((done) => done.has(target)) };
}

/**
 * The name `browserName` suggests for a download the app calls `name`. Playwright's
 * WebKit replaces its spaces with underscores.
 */
export function downloadName(name: string, browserName: string): string {
  return browserName === 'webkit' ? name.replace(/ /g, '_') : name;
}

/**
 * Extended test with common fixtures
 * Apps can import this and extend it further with app-specific fixtures
 */
export const test = base.extend({});

export { expect } from '@playwright/test';
