// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

import { Locator, Page, WorkerInfo, expect } from '@playwright/test';
import {
  base,
  Services,
  serviceUrlPattern,
  oidcStorageKey,
  authenticateWithKeycloak,
  waitForFirstVisible,
  ensureAuthenticatedShell,
  requirePrecondition,
} from '../shared-fixtures';
import { authStatePath } from '../auth-paths';
import { freshAuthStatePath, freshSavedAccessToken } from '../auth-state';
import { tokenIsFresh, cachedToken, sharedRequestContext } from '../api-cache';

/**
 * Caster-specific fixtures
 * Extends shared fixtures with Caster authentication
 */

/**
 * Caster-specific authentication helper
 * @param page - Playwright Page object
 * @param username - Keycloak username (default: 'admin')
 * @param password - Keycloak password (default: 'admin')
 */
export async function authenticateCasterWithKeycloak(
  page: Page,
  username: string = 'admin',
  password: string = 'admin'
): Promise<void> {
  await authenticateWithKeycloak(page, Services.Caster.UI, username, password);
}

/**
 * A newly-created project opens immediately in the project view. Verify that
 * navigation and return the project ID for API cleanup.
 */
export async function expectCasterProjectOpen(page: Page, projectName: string): Promise<string> {
  await page.waitForURL(/\/projects\/[a-f0-9-]+(?:[/?#]|$)/, { timeout: 10000 });
  await page.getByText(projectName, { exact: true }).waitFor({ state: 'visible', timeout: 10000 });

  const projectId = new URL(page.url()).pathname.match(/\/projects\/([a-f0-9-]+)/)?.[1];
  if (!projectId) {
    throw new Error(`Expected project URL after creating "${projectName}", received ${page.url()}`);
  }
  return projectId;
}

/** {@link getCasterApiContext} results, per page, reused while the token is fresh. */
const casterApiContexts = new WeakMap<Page, { apiUrl: string; token: string }>();

/**
 * Get an access token from session storage and the API URL from the Angular
 * app's runtime settings.  Both are needed by the API helper functions below.
 * Cached per `Page` and re-read once the token is within 60 s of expiry.
 */
async function getCasterApiContext(page: Page): Promise<{ apiUrl: string; token: string }> {
  const cached = casterApiContexts.get(page);
  if (cached && tokenIsFresh(cached.token)) return cached;
  const fresh = await readCasterApiContext(page);
  casterApiContexts.set(page, fresh);
  return fresh;
}

async function readCasterApiContext(page: Page): Promise<{ apiUrl: string; token: string }> {
  return page.evaluate(async () => {
    const settingsResp = await fetch('/assets/config/settings.env.json');
    const settings = await settingsResp.json();
    const apiUrl: string = settings.ApiUrl;

    let token: string | null = null;
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (key) {
        try {
          const val = JSON.parse(sessionStorage.getItem(key) || '');
          if (val.access_token) {
            token = val.access_token;
            break;
          }
        } catch {
          // not a token entry
        }
      }
    }

    if (!token) throw new Error('No access token found in session storage');
    return { apiUrl, token };
  });
}

/**
 * Page-free variant of `getCasterApiContext` for `beforeAll` seeders.
 * Reads the token from the saved session state via `freshSavedAccessToken`,
 * and the API URL from `Services` (not from the browser's runtime settings).
 * Pair with `cachedToken` from api-cache.ts for per-worker caching.
 */
async function getCasterApiContextFromSavedState(): Promise<{ apiUrl: string; token: string }> {
  const token = await cachedToken('caster', () => freshSavedAccessToken('caster'));
  return { apiUrl: Services.Caster.API, token };
}

/**
 * Page-free variant of `casterApi` for `beforeAll` seeders. Uses the shared
 * request context instead of `page.request`.
 */
async function casterApiPageFree<T = any>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  data?: unknown,
): Promise<CasterApiResponse<T>> {
  const { apiUrl, token } = await getCasterApiContextFromSavedState();
  const ctx = await sharedRequestContext();
  const res = await ctx.fetch(`${apiUrl}/api/${path.replace(/^\//, '')}`, {
    method,
    headers: { Authorization: `Bearer ${token}` },
    data,
  });
  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status(), body };
}

/**
 * Page-free variant of `casterCreate` for `beforeAll` seeders.
 */
async function casterCreatePageFree<T = any>(path: string, data: unknown): Promise<T> {
  const res = await casterApiPageFree<T>('POST', path, data);
  if (res.status !== 201 && res.status !== 200) {
    throw new Error(`POST /api/${path} returned ${res.status}: ${JSON.stringify(res.body)}`);
  }
  return res.body;
}

/**
 * Delete a Caster project via the API.
 * Reads the API URL from the Angular app's runtime settings, then calls
 * fetch() from the browser context with the authenticated user's token.
 * The Caster API has CORS configured to allow requests from the UI origin.
 */
async function deleteCasterProject(page: Page, projectId: string): Promise<number> {
  return page.evaluate(async (id: string) => {
    // Read the API URL from the Angular app's runtime config
    const settingsResp = await fetch('/assets/config/settings.env.json');
    const settings = await settingsResp.json();
    const apiUrl = settings.ApiUrl;

    // Get the access token from session storage
    let token: string | null = null;
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (key) {
        try {
          const val = JSON.parse(sessionStorage.getItem(key) || '');
          if (val.access_token) {
            token = val.access_token;
            break;
          }
        } catch {
          // not a token entry
        }
      }
    }

    if (!token) throw new Error('No access token found in session storage');

    const resp = await fetch(`${apiUrl}/api/projects/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    return resp.status;
  }, projectId);
}

/**
 * Delete a Caster VLAN pool via the API.
 * The Caster DELETE /api/vlans/pools/{id} endpoint requires a JSON body
 * with a `force` boolean (set to true to delete even if VLANs are in use).
 */
async function deleteCasterPool(page: Page, poolId: string): Promise<number> {
  const { apiUrl, token } = await getCasterApiContext(page);
  return page.evaluate(
    async ({ apiUrl, token, poolId }) => {
      const resp = await fetch(`${apiUrl}/api/vlans/pools/${poolId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ force: true }),
      });
      return resp.status;
    },
    { apiUrl, token, poolId },
  );
}

/**
 * Delete all Caster VLAN pools matching a given name via the API.
 * Lists all pools, finds every one matching the given name, and deletes each
 * with force=true.
 */
async function deleteCasterPoolByName(page: Page, poolName: string): Promise<number[]> {
  const { apiUrl, token } = await getCasterApiContext(page);
  return page.evaluate(
    async ({ apiUrl, token, poolName }) => {
      const listResp = await fetch(`${apiUrl}/api/vlans/pools`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!listResp.ok) return [listResp.status];
      const pools = await listResp.json();
      const matches = pools.filter((p: any) => p.name === poolName);
      if (matches.length === 0) return [404];

      const results: number[] = [];
      for (const pool of matches) {
        const delResp = await fetch(`${apiUrl}/api/vlans/pools/${pool.id}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ force: true }),
        });
        results.push(delResp.status);
      }
      return results;
    },
    { apiUrl, token, poolName },
  );
}

/**
 * Delete all Caster projects matching a given name via the API.
 * Lists all projects, finds every one matching the given name, and deletes each.
 */
async function deleteCasterProjectByName(page: Page, projectName: string): Promise<number[]> {
  const { apiUrl, token } = await getCasterApiContext(page);
  return page.evaluate(
    async ({ apiUrl, token, projectName }) => {
      const listResp = await fetch(`${apiUrl}/api/projects`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!listResp.ok) return [listResp.status];
      const projects = await listResp.json();
      const matches = projects.filter((p: any) => p.name === projectName);
      if (matches.length === 0) return [404];

      const results: number[] = [];
      for (const project of matches) {
        const delResp = await fetch(`${apiUrl}/api/projects/${project.id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        results.push(delResp.status);
      }
      return results;
    },
    { apiUrl, token, projectName },
  );
}

/**
 * Delete all Caster users matching a given name via the API.
 * Lists all users, finds every one matching the given name, and deletes each.
 * Matching on `name` (rather than the caller-chosen id) also sweeps up rows left
 * by a previous run that used a different id for the same test user.
 */
async function deleteCasterUserByName(page: Page, userName: string): Promise<number[]> {
  const { apiUrl, token } = await getCasterApiContext(page);
  return page.evaluate(
    async ({ apiUrl, token, userName }) => {
      const listResp = await fetch(`${apiUrl}/api/users`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!listResp.ok) return [listResp.status];
      const users = await listResp.json();
      const matches = users.filter((u: any) => u.name === userName);
      if (matches.length === 0) return [404];

      const results: number[] = [];
      for (const user of matches) {
        const delResp = await fetch(`${apiUrl}/api/users/${user.id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        results.push(delResp.status);
      }
      return results;
    },
    { apiUrl, token, userName },
  );
}

/**
 * Delete a Caster role by name via the API.
 * Lists all roles, finds the one matching the given name, and deletes it.
 */
async function deleteCasterRoleByName(page: Page, roleName: string): Promise<number> {
  const { apiUrl, token } = await getCasterApiContext(page);
  return page.evaluate(
    async ({ apiUrl, token, roleName }) => {
      const listResp = await fetch(`${apiUrl}/api/system-roles`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!listResp.ok) return listResp.status;
      const roles = await listResp.json();
      const role = roles.find((r: any) => r.name === roleName);
      if (!role) return 404;

      const delResp = await fetch(`${apiUrl}/api/system-roles/${role.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      return delResp.status;
    },
    { apiUrl, token, roleName },
  );
}

/**
 * Name prefix of the file-level shared projects Caster specs seed in `beforeAll`
 * (see {@link casterSharedProjectName}). Deliberately narrower than "E2E Shared": Blueprint's
 * run-level `E2E Shared Blueprint Caster Templates` project lives in Caster too and
 * must survive a Caster purge that runs while Blueprint specs still use it.
 */
const CASTER_SHARED_PROJECT_PREFIX = 'E2E Shared Project [';

/**
 * `E2E Shared Project [<label>] [w<parallelIndex>]`: the name of a project a spec file seeds
 * in `beforeAll` and shares between its tests. `label` is the spec file's name (plus a suffix
 * when the file seeds more than one).
 *
 * The file name alone is not enough: the chromium and firefox projects, or `--repeat-each`
 * copies, run the same file on two workers at once, and both would create the same project.
 * `parallelIndex` is unique among live workers and stable across a worker restart, so the
 * restarted worker's {@link seedCasterSharedProjectPageFree} replaces its predecessor's copy.
 */
export function casterSharedProjectName(label: string, workerInfo: Pick<WorkerInfo, 'parallelIndex'>): string {
  return `${CASTER_SHARED_PROJECT_PREFIX}${label}] [w${workerInfo.parallelIndex}]`;
}

/**
 * Create a file-level shared project (named by {@link casterSharedProjectName}, or starting
 * with it) and return its ID. Any project with the same name is deleted first: only this
 * worker slot uses the name, so a match is a leftover from a worker that died before its
 * `afterAll`, and keeping it would put two rows with the same name in the projects list.
 */
export async function seedCasterSharedProjectPageFree(name: string): Promise<string> {
  if (!name.startsWith(CASTER_SHARED_PROJECT_PREFIX)) {
    throw new Error(`Shared project "${name}" must start with "${CASTER_SHARED_PROJECT_PREFIX}" so teardown purges it`);
  }
  const res = await casterApiPageFree<Array<{ id: string; name: string }>>('GET', 'projects');
  if (res.status !== 200 || !Array.isArray(res.body)) {
    throw new Error(`GET /api/projects returned ${res.status}`);
  }
  for (const stale of res.body.filter((project) => project.name === name)) {
    await deleteCasterProjectPageFree(stale.id);
  }
  return seedCasterProjectPageFree(name);
}

/**
 * Names `search-and-filter-projects.spec.ts` used before it moved under
 * {@link CASTER_SHARED_PROJECT_PREFIX}. Still purged so a stack that holds leftovers from
 * those runs is cleaned up.
 */
const LEGACY_CASTER_PROJECT_PREFIXES = ['E2E Searchable Project [', 'E2E Unrelated Project ['];

/**
 * Global-teardown safety net: delete every Caster project named
 * {@link CASTER_SHARED_PROJECT_PREFIX} (or a legacy prefix), i.e. the file-level projects of a spec whose
 * worker died before its `afterAll`. Best effort: one failed DELETE is logged and the
 * rest still go. Uses the same saved-state token as the page-free seeders.
 */
export async function purgeAllCasterTestData(): Promise<void> {
  const res = await casterApiPageFree<Array<{ id: string; name: string }>>('GET', 'projects');
  if (res.status !== 200 || !Array.isArray(res.body)) {
    throw new Error(`GET /api/projects returned ${res.status}`);
  }
  const leftovers = res.body.filter((project) =>
    [CASTER_SHARED_PROJECT_PREFIX, ...LEGACY_CASTER_PROJECT_PREFIXES].some((prefix) => project.name?.startsWith(prefix))
  );
  const purged: string[] = [];
  for (const project of leftovers) {
    const del = await casterApiPageFree('DELETE', `projects/${project.id}`).catch((error) => {
      console.warn(`[caster purge] DELETE project "${project.name}" failed: ${error}`);
      return null;
    });
    if (del && (del.status === 204 || del.status === 200 || del.status === 404)) {
      purged.push(project.name);
    } else if (del) {
      console.warn(`[caster purge] DELETE project "${project.name}" returned ${del.status}`);
    }
  }
  if (purged.length > 0) {
    console.log(`[global-teardown] Caster: purged ${purged.length} leftover shared project(s): ${purged.join(', ')}`);
  }
}

/**
 * Caster-specific fixtures
 */
export type CasterFixtures = {
  casterAuthenticatedPage: Page;
  /** Register a Caster project ID to be deleted after the test completes */
  cleanupCasterProject: (projectId: string) => void;
  /** Register a Caster VLAN pool ID to be deleted after the test completes */
  cleanupCasterPool: (poolId: string) => void;
  /** Register a Caster project name to be deleted (pre-cleans leftovers and post-cleans after test) */
  cleanupCasterProjectByName: (projectName: string) => Promise<void>;
  /** Register a Caster pool name to be deleted (pre-cleans leftovers and post-cleans after test) */
  cleanupCasterPoolByName: (poolName: string) => Promise<void>;
  /** Register a Caster role name to be deleted (pre-cleans leftovers and post-cleans after test) */
  cleanupCasterRole: (roleName: string) => Promise<void>;
  /** Register a Caster user name to be deleted (pre-cleans leftovers and post-cleans after test) */
  cleanupCasterUser: (userName: string) => Promise<void>;
};

/**
 * Extended test with Caster-specific fixtures
 */
export const test = base.extend<CasterFixtures>({
  // Reuse the authenticated state global-setup captured for Caster, refreshed when
  // its token is near expiry. Auth-flow specs override this with an empty state;
  // fallback login keeps normal specs working if setup could not provision a token.
  storageState: async ({ browser }, use) => use(await freshAuthStatePath('caster', browser)),

  cleanupCasterProject: async ({ page }, use) => {
    const projectIds: string[] = [];
    await use((id: string) => {
      projectIds.push(id);
    });
    // Teardown: delete all registered projects via the Caster API
    for (const projectId of projectIds) {
      try {
        const status = await deleteCasterProject(page, projectId);
        console.log(`Cleanup: Deleted project ${projectId}, status: ${status}`);
      } catch (e) {
        console.warn(`Cleanup: Failed to delete project ${projectId}: ${e}`);
      }
    }
  },
  cleanupCasterProjectByName: async ({ page }, use) => {
    const projectNames: string[] = [];
    await use(async (name: string) => {
      projectNames.push(name);
      // Pre-clean: try to delete leftover projects from a previous failed run
      try {
        await deleteCasterProjectByName(page, name);
      } catch {
        // ignore – project may not exist yet
      }
    });
    // Post-clean: delete all registered projects by name
    for (const name of projectNames) {
      try {
        const statuses = await deleteCasterProjectByName(page, name);
        console.log(`Cleanup: Deleted project(s) "${name}", statuses: ${statuses}`);
      } catch (e) {
        console.warn(`Cleanup: Failed to delete project "${name}": ${e}`);
      }
    }
  },
  cleanupCasterPool: async ({ page }, use) => {
    const poolIds: string[] = [];
    await use((id: string) => {
      poolIds.push(id);
    });
    // Teardown: delete all registered pools via the Caster API
    for (const poolId of poolIds) {
      try {
        const status = await deleteCasterPool(page, poolId);
        console.log(`Cleanup: Deleted pool ${poolId}, status: ${status}`);
      } catch (e) {
        console.warn(`Cleanup: Failed to delete pool ${poolId}: ${e}`);
      }
    }
  },
  cleanupCasterPoolByName: async ({ page }, use) => {
    const poolNames: string[] = [];
    await use(async (name: string) => {
      poolNames.push(name);
      // Pre-clean: try to delete leftover pools from a previous failed run
      try {
        await deleteCasterPoolByName(page, name);
      } catch {
        // ignore – pool may not exist yet
      }
    });
    // Post-clean: delete all registered pools by name
    for (const name of poolNames) {
      try {
        const statuses = await deleteCasterPoolByName(page, name);
        console.log(`Cleanup: Deleted pool(s) "${name}", statuses: ${statuses}`);
      } catch (e) {
        console.warn(`Cleanup: Failed to delete pool "${name}": ${e}`);
      }
    }
  },
  cleanupCasterRole: async ({ page }, use) => {
    const roleNames: string[] = [];
    await use(async (name: string) => {
      roleNames.push(name);
      // Pre-clean: try to delete leftover role from a previous failed run
      try {
        await deleteCasterRoleByName(page, name);
      } catch {
        // ignore – role may not exist yet
      }
    });
    // Post-clean: delete all registered roles
    for (const name of roleNames) {
      try {
        const status = await deleteCasterRoleByName(page, name);
        console.log(`Cleanup: Deleted role "${name}", status: ${status}`);
      } catch (e) {
        console.warn(`Cleanup: Failed to delete role "${name}": ${e}`);
      }
    }
  },
  cleanupCasterUser: async ({ page }, use) => {
    const userNames: string[] = [];
    await use(async (name: string) => {
      userNames.push(name);
      // Pre-clean: try to delete a leftover user from a previous failed run. A
      // stale row would make the "user appears in the list" assertion pass for
      // the wrong reason, and its id would collide on create.
      try {
        await deleteCasterUserByName(page, name);
      } catch {
        // ignore – user may not exist yet
      }
    });
    // Post-clean: delete all registered users by name
    for (const name of userNames) {
      try {
        const statuses = await deleteCasterUserByName(page, name);
        console.log(`Cleanup: Deleted user(s) "${name}", statuses: ${statuses}`);
      } catch (e) {
        console.warn(`Cleanup: Failed to delete user "${name}": ${e}`);
      }
    }
  },
  casterAuthenticatedPage: async ({ page, storageState }, use) => {
    await ensureAuthenticatedShell(page, {
      app: 'caster',
      url: Services.Caster.UI,
      shell: page.getByRole('button', { name: 'Admin User', exact: true }),
      login: authenticateCasterWithKeycloak,
      restoreSession: storageState === authStatePath('caster'),
      fromSavedState: storageState === authStatePath('caster'),
    });

    await use(page);
  },
});

/**
 * Click the Add New Role button and wait for the dialog to open.
 * The MatTooltip overlay can intercept the first click, so retry if needed.
 */
export async function clickAddRoleButton(page: Page): Promise<void> {
  const permHeader = page.getByRole('columnheader', { name: 'Permissions' });
  const addButton = permHeader.getByRole('button').first();
  const dialog = page.getByRole('dialog');

  for (let attempt = 0; attempt < 3; attempt++) {
    await addButton.click();
    try {
      await dialog.waitFor({ state: 'visible', timeout: 3000 });
      return;
    } catch {
      // dialog didn't open — tooltip may have intercepted the click
    }
  }
  // Final attempt — let it throw with a clear timeout
  await addButton.click();
  await dialog.waitFor({ state: 'visible', timeout: 5000 });
}

/**
 * Navigate to the admin Users section and wait for the users table to render.
 */
export async function gotoCasterUsersAdmin(page: Page): Promise<void> {
  await page.goto(Services.Caster.UI + '/admin?section=Users');
  await page.getByRole('columnheader', { name: 'ID' }).waitFor({ state: 'visible', timeout: 20000 });
}

/**
 * Click the Add User button in the ID column header and wait for the modal.
 * Mirrors clickAddRoleButton: the MatTooltip overlay can swallow the first click.
 */
export async function openAddUserDialog(page: Page): Promise<Locator> {
  const addButton = page.getByRole('button', { name: 'Add User', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Add User' });

  for (let attempt = 0; attempt < 3; attempt++) {
    await addButton.click();
    try {
      await dialog.waitFor({ state: 'visible', timeout: 3000 });
      return dialog;
    } catch {
      // dialog didn't open — tooltip may have intercepted the click
    }
  }
  // Final attempt — let it throw with a clear timeout
  await addButton.click();
  await dialog.waitFor({ state: 'visible', timeout: 5000 });
  return dialog;
}

/**
 * The groups-table cell for exactly this group name.
 *
 * Exact matching is deliberate: `getByRole` name matching is substring-based by
 * default, and these suites use names like "Bulk Delete 1" / "Bulk Delete 2"
 * where a substring match would silently resolve the wrong row.
 */
export function casterGroupCell(page: Page, name: string): Locator {
  return page.getByRole('cell', { name, exact: true });
}

/**
 * Navigate to the admin Groups section and wait for the groups table to render.
 */
export async function gotoCasterGroupsAdmin(page: Page): Promise<void> {
  await page.goto(Services.Caster.UI + '/admin?section=Groups');
  await page
    .getByRole('columnheader', { name: 'Group Name' })
    .waitFor({ state: 'visible', timeout: 20000 });
}

/**
 * Click the "+" button in the groups table header and wait for the create modal.
 * Mirrors clickAddRoleButton: the MatTooltip overlay can swallow the first click.
 */
export async function openCreateGroupDialog(page: Page): Promise<Locator> {
  const addButton = page.getByRole('table').getByRole('button').first();
  const dialog = page.getByRole('dialog', { name: 'Add Group' });

  for (let attempt = 0; attempt < 3; attempt++) {
    await addButton.click();
    try {
      await dialog.waitFor({ state: 'visible', timeout: 3000 });
      return dialog;
    } catch {
      // dialog didn't open — tooltip may have intercepted the click
    }
  }
  // Final attempt — let it throw with a clear timeout
  await addButton.click();
  await dialog.waitFor({ state: 'visible', timeout: 5000 });
  return dialog;
}

/**
 * Create a group from the admin Groups table and wait until it is listed.
 *
 * Waits for the create dialog to leave the DOM, not just for the new row to show
 * up. Angular Material keeps a closing mat-dialog-container mounted for the
 * length of its exit animation, and the row often appears first — so a caller
 * that opened its next dialog immediately would briefly have two role="dialog"
 * elements on the page, and any unscoped `getByRole('dialog')` would blow up
 * with a strict mode violation. That race is what made the groups suite flaky.
 */
export async function createCasterGroup(page: Page, name: string): Promise<void> {
  const dialog = await openCreateGroupDialog(page);
  await dialog.getByRole('textbox', { name: 'Name' }).fill(name);
  await dialog.getByRole('button', { name: 'Save' }).click();

  await casterGroupCell(page, name).waitFor({ state: 'visible', timeout: 20000 });
  await dialog.waitFor({ state: 'detached', timeout: 10000 });
}

/**
 * Delete a group from the admin Groups table, confirming the prompt, and wait
 * until both the row and the confirmation dialog are gone (see createCasterGroup
 * for why the dialog has to be waited on as well).
 */
export async function deleteCasterGroup(page: Page, name: string): Promise<void> {
  // The row's first button is the trash icon; the second one renames.
  await page
    .getByRole('row')
    .filter({ has: casterGroupCell(page, name) })
    .getByRole('button')
    .first()
    .click();

  const dialog = page.getByRole('dialog', { name: 'Delete Group' });
  await dialog.waitFor({ state: 'visible', timeout: 10000 });
  await dialog.getByRole('button', { name: 'Delete' }).click();

  await casterGroupCell(page, name).waitFor({ state: 'detached', timeout: 20000 });
  await dialog.waitFor({ state: 'detached', timeout: 10000 });
}

/**
 * Navigate to the admin VLANs section and wait for the Pools table to render.
 */
export async function gotoCasterVlansAdmin(page: Page): Promise<void> {
  await page.goto(Services.Caster.UI + '/admin?section=VLANs');
  await page
    .getByRole('columnheader', { name: 'Pool Name' })
    .waitFor({ state: 'visible', timeout: 20000 });
}

/**
 * The Pools-table row for exactly this pool name. The row's actions cell is named
 * "<name> actions" and its partitions row "<name> partitions", so only an exact
 * cell match picks out the pool itself (see casterGroupCell).
 */
export function casterPoolRow(page: Page, name: string): Locator {
  return page
    .getByRole('tabpanel', { name: 'Pools' })
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name, exact: true }) });
}

/** A unique pool name: the UI names every pool it adds "New Pool", so specs that need a row of their own seed one. */
export function casterPoolName(label: string, theme: string, repeatEachIndex: number): string {
  return `E2E Pool ${label} ${theme} ${repeatEachIndex} ${Date.now().toString(36)}`;
}

/** A Caster API response: the status code and the parsed JSON body (null when there is none). */
export interface CasterApiResponse<T = any> {
  status: number;
  body: T;
}

/**
 * Call the Caster API as the signed-in user. Seeding through the API keeps a spec
 * on the screen it is testing, and lets API-level specs assert status codes the
 * UI never shows. `path` is relative to `/api/`.
 */
export async function casterApi<T = any>(
  page: Page,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  data?: unknown
): Promise<CasterApiResponse<T>> {
  const { apiUrl, token } = await getCasterApiContext(page);
  const res = await page.request.fetch(`${apiUrl}/api/${path.replace(/^\//, '')}`, {
    method,
    headers: { Authorization: `Bearer ${token}` },
    data,
  });
  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status(), body };
}

/** POST to the Caster API and return the created entity, failing loudly if it wasn't created. */
async function casterCreate<T = any>(page: Page, path: string, data: unknown): Promise<T> {
  const res = await casterApi<T>(page, 'POST', path, data);
  if (res.status !== 201 && res.status !== 200) {
    throw new Error(`POST /api/${path} returned ${res.status}: ${JSON.stringify(res.body)}`);
  }
  return res.body;
}

/** Create a project through the API and return its ID. Register it with `cleanupCasterProject`. */
export async function seedCasterProject(page: Page, name: string): Promise<string> {
  return (await casterCreate(page, 'projects', { name })).id;
}

/** Create a VLAN pool through the API and return its ID. Register it with `cleanupCasterPool`. */
export async function seedCasterPool(page: Page, name: string): Promise<string> {
  return (await casterCreate(page, 'vlans/pools', { name })).id;
}

/** Create a directory through the API and return its ID. */
export async function seedCasterDirectory(
  page: Page,
  projectId: string,
  name: string,
  settings: { parentId?: string; terraformVersion?: string; parallelism?: number } = {}
): Promise<string> {
  return (await casterCreate(page, 'directories', { name, projectId, ...settings })).id;
}

/** Create a design through the API and return its ID. */
export async function seedCasterDesign(page: Page, directoryId: string, name: string): Promise<string> {
  return (await casterCreate(page, 'designs', { name, directoryId })).id;
}

/** Create a file through the API and return its ID. */
export async function seedCasterFile(
  page: Page,
  directoryId: string,
  name: string,
  content: string,
  workspaceId?: string
): Promise<string> {
  return (await casterCreate(page, 'files', { name, directoryId, content, workspaceId })).id;
}

/** Create a workspace through the API and return its ID. */
export async function seedCasterWorkspace(page: Page, directoryId: string, name: string): Promise<string> {
  return (await casterCreate(page, 'workspaces', { name, directoryId })).id;
}

/**
 * Page-free seed functions for `beforeAll` — use the saved Caster token instead of
 * extracting it from a page's session storage. Pair with `deleteCasterProjectPageFree`
 * in `afterAll`.
 */

/** Page-free variant for beforeAll: create project via API using saved token. */
export async function seedCasterProjectPageFree(name: string): Promise<string> {
  return (await casterCreatePageFree('projects', { name })).id;
}

/** Page-free variant for beforeAll: create directory via API using saved token. */
export async function seedCasterDirectoryPageFree(
  projectId: string,
  name: string,
  settings: { parentId?: string; terraformVersion?: string; parallelism?: number } = {},
): Promise<string> {
  return (await casterCreatePageFree('directories', { name, projectId, ...settings })).id;
}

/** Page-free variant for beforeAll: create workspace via API using saved token. */
export async function seedCasterWorkspacePageFree(directoryId: string, name: string): Promise<string> {
  return (await casterCreatePageFree('workspaces', { name, directoryId })).id;
}

/** Page-free variant for beforeAll: create design via API using saved token. */
export async function seedCasterDesignPageFree(directoryId: string, name: string): Promise<string> {
  return (await casterCreatePageFree('designs', { name, directoryId })).id;
}

/** Page-free variant for beforeAll: delete project via API using saved token. */
export async function deleteCasterProjectPageFree(projectId: string): Promise<void> {
  const res = await casterApiPageFree('DELETE', `projects/${projectId}`);
  if (res.status !== 204 && res.status !== 200) {
    throw new Error(`DELETE /api/projects/${projectId} returned ${res.status}`);
  }
}

/** Delete a design via API using saved token. */
export async function deleteCasterDesignPageFree(designId: string): Promise<void> {
  const res = await casterApiPageFree('DELETE', `designs/${designId}`);
  if (res.status !== 204 && res.status !== 200) {
    throw new Error(`DELETE /api/designs/${designId} returned ${res.status}`);
  }
}

/** Delete a workspace via API using saved token. */
export async function deleteCasterWorkspacePageFree(workspaceId: string): Promise<void> {
  const res = await casterApiPageFree('DELETE', `workspaces/${workspaceId}`);
  if (res.status !== 204 && res.status !== 200 && res.status !== 404) {
    throw new Error(`DELETE /api/workspaces/${workspaceId} returned ${res.status}`);
  }
}

/**
 * Open a project and expand one of its top-level directories in the sidebar.
 * The section buttons (FILES, WORKSPACES, DESIGNS) render only once it is expanded.
 */
export async function openCasterDirectory(page: Page, projectId: string, directoryName: string): Promise<void> {
  await page.goto(`${Services.Caster.UI}/projects/${projectId}`);
  const directory = page.getByRole('button', { name: directoryName, exact: true });
  await directory.waitFor({ state: 'visible', timeout: 15000 });
  await directory.click();
  await page
    .getByRole('region', { name: directoryName })
    .getByRole('button', { name: 'FILES', exact: true })
    .waitFor({ state: 'visible', timeout: 10000 });
}

/**
 * What the open file's editor holds, read from Monaco rather than its virtualized
 * DOM, which only renders the visible lines. Null until Monaco has loaded, so
 * `expect.poll` can wait on it.
 */
export async function casterEditorContent(page: Page): Promise<string | null> {
  return page.evaluate(() => (window as any).monaco?.editor?.getEditors?.()[0]?.getValue() ?? null);
}

/**
 * The modules in `caster/module-catalog/`, which the Designer and file-editor specs
 * build designs and files from. Keyed by the Path Caster gives each module.
 */
export const TEST_MODULES = {
  blankMachine: 'crucible-modules/blank-machine',
  routerGateway: 'crucible-modules/router-gateway',
} as const;

/**
 * Require the test module catalog to be what Caster's module source serves, and
 * return the matching modules by key. Listing modules syncs the sources first, so
 * a catalog published since the last sync is picked up here.
 *
 * The catalog has to come from a git module source, so it is something the
 * deployment owns rather than something a test can seed: Caster's
 * `POST /api/modules` cannot create a module (it fails with a missing AutoMapper
 * map), and the dev stack's source is the Gitea repository
 * `crucible/crucible-terraform-modules`. Publish the catalog there with
 * `caster/module-catalog/publish.sh`.
 */
export async function requireTestModuleCatalog(
  page: Page
): Promise<Record<keyof typeof TEST_MODULES, { id: string; name: string; path: string }>> {
  await requireModuleSourceReachable(page);
  const res = await casterApi<any[]>(page, 'GET', 'modules');
  const modules = res.status === 200 ? res.body : [];
  const found = Object.fromEntries(
    Object.entries(TEST_MODULES).map(([key, path]) => [key, modules.find((m) => m.path === path)])
  ) as Record<keyof typeof TEST_MODULES, any>;

  requirePrecondition(
    Object.values(found).every(Boolean),
    `Caster's module source does not serve the test module catalog (${Object.values(TEST_MODULES).join(', ')}). ` +
      'Start the AppHost with Launch__Gitea=true and run caster/module-catalog/publish.sh.'
  );
  return found;
}

/**
 * Skip the calling test unless Caster has at least one module source configured.
 *
 * With none, Caster answers every module sync with "No module source is configured"
 * before it looks at the requested source, so specs about how a sync of a particular
 * source is answered cannot run. The dev stack only configures one when the AppHost
 * starts with Launch__Gitea=true.
 */
export async function requireModuleSource(page: Page): Promise<void> {
  const res = await casterApi<any[]>(page, 'GET', 'modules/sources');
  requirePrecondition(
    res.status === 200 && Array.isArray(res.body) && res.body.length > 0,
    'Caster has no module source configured (GET /api/modules/sources is empty). ' +
      'Start the AppHost with Launch__Gitea=true.'
  );
  await requireModuleSourceReachable(page);
}

/**
 * Skip the calling test unless the Gitea serving Caster's module source answers.
 *
 * The AppHost configures caster-api with the Gitea repository whether or not Gitea
 * is started, so "a source is configured" does not mean a sync can reach it; with
 * Gitea down every module listing hangs on the git fetch and the spec dies on a 10s
 * API timeout. Checking Gitea directly turns that into a named precondition. A
 * target without a Gitea URL (minikube) has its own source and skips this probe.
 */
async function requireModuleSourceReachable(page: Page): Promise<void> {
  const gitea = Services.Caster.ModuleSourceGitea;
  if (!gitea) return;
  const up = await page.request
    .get(`${gitea}/api/healthz`, { timeout: 10_000 })
    .then((r) => r.ok())
    .catch(() => false);
  requirePrecondition(
    up,
    `Gitea, Caster's module source, is not reachable at ${gitea}. ` +
      "Start the AppHost with Launch__Gitea=true (or start the 'gitea' and 'gitea-seed' resources), " +
      'then run caster/module-catalog/publish.sh.'
  );
}

/**
 * Themes every Caster functional spec is parameterized over. Each spec runs once
 * per entry so every screen is exercised in both light and dark mode.
 */
export const CASTER_THEMES = ['light', 'dark'] as const;
export type CasterTheme = (typeof CASTER_THEMES)[number];

/** Whether Caster is currently rendering the dark theme. */
export async function casterIsDarkTheme(page: Page): Promise<boolean> {
  return page.evaluate(() => document.body.classList.contains('darkMode'));
}

/**
 * Switch Caster between light and dark theme by writing its persisted preference
 * directly to localStorage, then reload and wait for the theme to apply.
 *
 * Caster persists the selected theme in the `auth` and `currentUser` slices of its
 * Akita store, saved to localStorage under 'akita-project-ui' (main.ts lines 18-57).
 * The theme value is "light-theme" or "dark-theme". A theme set this way survives
 * reloads and client-side navigations; the saved auth state carries no localStorage,
 * so every test's fresh browser context starts light.
 *
 * No-ops when the requested theme is already active, so callers can use it to
 * restore state unconditionally.
 *
 * Dark-theme localStorage structure captured from Caster UI 2026-11-09 (caster.ui
 * main.ts debounceTime(1000) means the toggle's write lands ~1s after the click):
 *
 * {
 *   "$cache": { "currentUser": false, "auth": false, ... },
 *   "currentUser": { "name": "...", "id": "...", "theme": "dark-theme", ... },
 *   "auth": { "theme": "dark-theme" },
 *   ...
 * }
 */
export async function setCasterTheme(page: Page, theme: CasterTheme): Promise<void> {
  const want = theme === 'dark';
  if ((await casterIsDarkTheme(page)) === want) return;

  const themeValue = theme === 'dark' ? 'dark-theme' : 'light-theme';

  // The app saves its own state about a second after it changes, which can overwrite this
  // write before the reload reads it, so write and reload again if the theme did not take.
  await expect(async () => {
    await page.evaluate(
      ({ key, themeValue }) => {
        const existing = localStorage.getItem(key);
        const state = existing ? JSON.parse(existing) : {};

        // Update both auth and currentUser theme fields
        if (!state.auth) state.auth = {};
        state.auth.theme = themeValue;

        if (!state.currentUser) state.currentUser = {};
        state.currentUser.theme = themeValue;

        localStorage.setItem(key, JSON.stringify(state));
      },
      { key: 'akita-project-ui', themeValue }
    );

    // Reload to apply the persisted theme
    await page.reload();
    await page.locator('app-root').waitFor({ state: 'attached', timeout: 15000 });
    await expect.poll(() => casterIsDarkTheme(page), { timeout: 5000 }).toBe(want);
  }).toPass({ timeout: 25000 });
}

/**
 * Toggle Caster's theme via the user menu's "Dark Theme" switch, for specs whose
 * subject IS the toggle. Production tests should use `setCasterTheme` instead
 * (localStorage write + reload is faster and doesn't exercise the menu).
 */
export async function toggleCasterThemeViaMenu(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Admin User', exact: true }).click();
  const toggle = page.getByRole('switch', { name: 'Dark Theme' });
  await toggle.waitFor({ state: 'visible', timeout: 10000 });
  const wasChecked = await toggle.isChecked();
  await toggle.click();

  // Close the menu, and wait for its overlay to tear down so a lingering CDK
  // backdrop can't silently intercept the test's next click.
  await page.keyboard.press('Escape');
  await page.locator('.mat-mdc-menu-panel').waitFor({ state: 'detached', timeout: 5000 });
  await page.locator('.cdk-overlay-backdrop').waitFor({ state: 'detached', timeout: 5000 });

  // Wait for the theme to apply to body
  const wantDark = !wasChecked;
  await page
    .locator('body')
    .evaluate(
      (body, expected) =>
        new Promise<void>((resolve, reject) => {
          if (body.classList.contains('darkMode') === expected) return resolve();
          const observer = new MutationObserver(() => {
            if (body.classList.contains('darkMode') === expected) {
              observer.disconnect();
              resolve();
            }
          });
          observer.observe(body, { attributes: true, attributeFilter: ['class'] });
          setTimeout(() => {
            observer.disconnect();
            reject(new Error(`Theme did not become ${expected ? 'dark' : 'light'}`));
          }, 10000);
        }),
      wantDark,
    );
}

export { expect } from '@playwright/test';
export { Services, serviceUrlPattern, oidcStorageKey, waitForFirstVisible };
