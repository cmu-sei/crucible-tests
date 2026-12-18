// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

/**
 * Player API helpers for tests across Crucible apps.
 *
 * Lives at the repo root because a Player *view* is the precondition for most of
 * the Player family: the Player VM UI keys everything off a view id, the Console
 * UI resolves a VM that belongs to a view's team, and Steamfitter can only start
 * a scenario that is bound to one. Tests that need a view create one here,
 * exercise the scenario, then delete it — never discover an existing view, which
 * makes a test silently dependent on whatever the environment happens to hold.
 *
 * `POST /api/views` with `createAdminTeam: true` (the default) does four things
 * in one call, which is why view creation is all the seeding most specs need:
 *   1. creates the view,
 *   2. creates an "Admin" team in it with the view-creator team role,
 *   3. adds the calling user to that team, and
 *   4. makes that membership the caller's *primary* team for the view.
 * The primary team matters: the VM UI's map page renders "View Not Found" when
 * `getPrimaryTeamId` comes back empty, so a view without one looks like a
 * missing view.
 *
 * This is the only place in the suite that POSTs or DELETEs a view.
 * `player/fixtures.ts` and `steamfitter/fixtures.ts` used to carry their own
 * copies and now call these; `steamfitter/fixtures.ts` keeps thin wrappers that
 * adapt the signatures its specs already use. Add to this file rather than
 * growing a second copy somewhere else.
 */

import { Services } from './shared-fixtures';
import { cachedUserToken, sharedRequestContext } from './api-cache';

/**
 * The Keycloak client used for API-level seeding.
 *
 * `player.api` and `player.ui` are browser clients with direct access grants
 * *disabled*, so neither can do a password grant. `player.vm.api` can, and its
 * default scopes include both `player` and `player-vm` — each of which
 * contributes its own audience — so one token is accepted by the Player API and
 * the Player VM API alike. That is what lets `player-helpers` and
 * `playerVm/vm-helpers` share a token instead of fetching one each.
 *
 * It is overridable because the client is *not* in every realm. The Aspire dev
 * realm has it; the helm/Minikube realm
 * (`helm-charts/charts/crucible-apps/files/crucible-realm.json`) ships
 * `player.ui`, `player.vm.ui`, `player.vm.console.ui`, `player.vm.swagger`,
 * `player.vm.admin` and `player.vm.webhooks` and no `player.vm.api` at all, so
 * seeding there needs a different client named through the environment.
 * Whichever client you point this at must allow a direct access grant and must
 * carry both the `player` and `player-vm` audiences, or half the seeding calls
 * will 401 while the other half succeed.
 */
const SEEDING_CLIENT_ID = process.env.PLAYER_SEEDING_CLIENT_ID || 'player.vm.api';
const SEEDING_SCOPE = process.env.PLAYER_SEEDING_SCOPE || 'openid profile player player-vm';

/**
 * Acquire a bearer token that both the Player API and the Player VM API accept.
 * Default credentials are `admin`/`admin`, the seed Keycloak user holding the
 * `Administrator` realm role (which Player maps to a role with every system
 * permission, so the caller can create views and manage their teams).
 */
export async function getPlayerToken(
  username: string = 'admin',
  password: string = 'admin'
): Promise<string> {
  return cachedUserToken('crucible', SEEDING_CLIENT_ID, username, SEEDING_SCOPE, () =>
    fetchPlayerToken(username, password)
  );
}

async function fetchPlayerToken(username: string, password: string): Promise<string> {
  const keycloak = Services.Keycloak.replace(/\/$/, '');
  const ctx = await sharedRequestContext();
  {
    const res = await ctx.post(`${keycloak}/realms/crucible/protocol/openid-connect/token`, {
      form: {
        client_id: SEEDING_CLIENT_ID,
        grant_type: 'password',
        username,
        password,
        scope: SEEDING_SCOPE,
      },
    });
    if (!res.ok()) {
      const body = await res.text();
      // A 400/401 here is almost always the client rather than the credentials:
      // `player.vm.api` does not exist in the helm realm. Say so, because the
      // failure surfaces in a `beforeAll` and otherwise reads as a bad password.
      const hint =
        res.status() === 400 || res.status() === 401
          ? `\nThe seeding client is '${SEEDING_CLIENT_ID}'. If this deployment's realm does not ` +
            'have that client (the helm/Minikube realm does not), set PLAYER_SEEDING_CLIENT_ID to ' +
            'one that allows a direct access grant and carries the player and player-vm audiences.'
          : '';
      throw new Error(
        `Player token request failed for ${username} (${res.status()}): ${body}${hint}`
      );
    }
    const data = await res.json();
    return data.access_token as string;
  }
}

/**
 * The user id a token was issued for — its `sub` claim.
 *
 * Player and the VM API both identify a user by `sub`, so this is the id that appears in a team
 * membership, in a `VmUser` row and in a `JoinUser` invocation. Reading it off the token is the only way
 * to get it without a name: `GET /api/users` returns everyone, and matching the caller by display name
 * picks the wrong row the moment a realm has two people called Administrator.
 *
 * The signature is not verified, because nothing here is trusting the token — it is being read back after
 * Keycloak issued it to us seconds earlier.
 */
export function tokenUserId(token: string): string {
  const payload = token.split('.')[1];

  if (!payload) {
    throw new Error('The token has no payload segment, so it is not a JWT and carries no user id.');
  }

  // Base64url, and JWTs drop the padding.
  const json = Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  const claims = JSON.parse(json) as { sub?: unknown };

  if (typeof claims.sub !== 'string' || claims.sub.length === 0) {
    throw new Error(
      'The token has no `sub` claim. Every Crucible service keys a user on it, so a token without ' +
        'one would not authenticate either — check the scopes the seeding client requests.'
    );
  }

  return claims.sub;
}

function authHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}

async function playerCall<T = any>(
  token: string,
  path: string,
  opts: { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: unknown } = {}
): Promise<{ ok: boolean; status: number; data: T; text: string }> {
  const base = Services.Player.API.replace(/\/$/, '');
  const ctx = await sharedRequestContext();
  {
    const res = await ctx.fetch(`${base}${path}`, {
      method: opts.method ?? 'GET',
      headers: authHeaders(token),
      data: opts.body,
    });
    const text = await res.text();
    let data: any;
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch {
      /* non-JSON body (an error page, say) — callers get `text` instead */
    }
    return { ok: res.ok(), status: res.status(), data, text };
  }
}

export interface PlayerFile {
  id: string;
  name: string;
}

/**
 * Upload a file to a view, assigned to the given teams, as the view's Files page does. Pair every call with
 * {@link deleteFile}.
 */
export async function uploadViewFile(
  token: string,
  viewId: string,
  teamIds: string[],
  file: { name: string; mimeType: string; content: string }
): Promise<PlayerFile> {
  const base = Services.Player.API.replace(/\/$/, '');
  const form = new FormData();
  form.append('viewId', viewId);
  for (const teamId of teamIds) form.append('teamIds', teamId);
  form.append('ToUpload', new Blob([file.content], { type: file.mimeType }), file.name);
  const ctx = await sharedRequestContext();
  {
    const res = await ctx.post(`${base}/api/files`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      multipart: form,
    });
    const text = await res.text();
    if (!res.ok()) {
      throw new Error(`uploadViewFile failed for ${file.name} (${res.status()}): ${text}`);
    }
    const answer = JSON.parse(text) as PlayerFile[];
    const uploaded = answer.find((f) => f.name === file.name);
    if (!uploaded) {
      // the API may have renamed it; leave nothing behind
      for (const f of answer) await deleteFile(token, f.id);
      throw new Error(`uploadViewFile: ${file.name} is not in the upload's answer: ${text}`);
    }
    return uploaded;
  }
}

export async function deleteFile(token: string, fileId: string): Promise<void> {
  const r = await playerCall(token, `/api/files/${fileId}`, { method: 'DELETE' });
  if (!r.ok && r.status !== 404) {
    console.warn(`deleteFile failed for ${fileId} (${r.status}): ${r.text}`);
  }
}

export interface PlayerView {
  id: string;
  name: string;
}

export interface PlayerTeam {
  id: string;
  name: string;
}

/**
 * Create an active, non-template Player view owned by the caller.
 *
 * Names are not unique in Player, so this deliberately does *not* reuse an
 * existing view with the same name: a per-test view is what keeps assertions
 * deterministic (a freshly created view has no maps and no VMs, which several
 * specs assert on). Pair every call with {@link deleteView} in teardown.
 */
export async function createView(
  token: string,
  name: string,
  description: string = `E2E seed data — ${name}`
): Promise<PlayerView> {
  const r = await playerCall<PlayerView>(token, '/api/views', {
    method: 'POST',
    body: {
      name,
      description,
      status: 'Active',
      isTemplate: false,
      createAdminTeam: true,
    },
  });
  if (!r.ok) {
    throw new Error(`createView failed for "${name}" (${r.status}): ${r.text}`);
  }
  return r.data;
}

/**
 * Clone a view: `POST /api/views/{id}/clone`, the call the Player UI's "Clone"
 * makes and the one an exercise is started from a template with.
 *
 * Two things about the child matter to anything that asserts on it, and neither is
 * obvious from the call:
 *
 *   - **The caller is not in it.** `ViewEntity.Clone()` copies the teams (names,
 *     roles, permissions and applications) but resets `Memberships`, so nobody is a
 *     member of the new view and the caller has no *primary* team in it. Endpoints
 *     that filter by the caller's teams therefore return nothing for a clone even
 *     to the user who made it — see `getMapsForView` in `playerVm/vm-helpers.ts`.
 *   - **Its teams are the parent's by name, not by id.** New rows, new ids, same
 *     names — which is exactly how the VM API re-points a cloned map at the child's
 *     team.
 *
 * The child holds `ParentViewId`, and that is what the Player API puts in the
 * `ViewCreated` webhook as `ParentId`. Pair every call with {@link deleteView}.
 */
export async function cloneView(
  token: string,
  viewId: string,
  name?: string
): Promise<PlayerView> {
  const r = await playerCall<PlayerView>(token, `/api/views/${viewId}/clone`, {
    method: 'POST',
    // An omitted name is "Clone of {parent}", which is fine but not unique; specs
    // pass their own so a leftover is recognisable.
    body: { name },
  });
  if (!r.ok) {
    throw new Error(`cloneView failed for ${viewId} (${r.status}): ${r.text}`);
  }
  return r.data;
}

/**
 * Delete a view and everything Player cascades from it (teams, memberships).
 * Tolerates 404 so it is safe to call from a `finally` that may run after the
 * view is already gone. Cleanup failures are warnings, not throws: a teardown
 * that throws replaces the test's real failure with its own.
 *
 * Returns whether the view is actually gone, so a caller that logs its own
 * cleanup does not report a leak as a deletion. A leaked view is worth noticing:
 * they accumulate across runs and skew any spec that reads the view list.
 */
export async function deleteView(token: string, viewId: string): Promise<boolean> {
  const r = await playerCall(token, `/api/views/${viewId}`, { method: 'DELETE' });
  if (!r.ok && r.status !== 404) {
    console.warn(`deleteView failed for ${viewId} (${r.status}): ${r.text}`);
    return false;
  }
  return true;
}

/**
 * Every view the caller can see (`GET /api/views`; the seed admin sees all of
 * them). For finding a test's own leftovers by name — never for picking a view to
 * test against.
 */
export async function listViews(token: string): Promise<PlayerView[]> {
  const r = await playerCall<PlayerView[]>(token, '/api/views');
  if (!r.ok) {
    throw new Error(`listViews failed (${r.status}): ${r.text}`);
  }
  return r.data;
}

/**
 * The view's teams, in the order the API returns them. A view created by
 * {@link createView} has exactly one — "Admin", with the caller in it — so
 * `(await getViewTeams(token, viewId))[0]` is the team to hang seeded VMs off.
 */
export async function getViewTeams(token: string, viewId: string): Promise<PlayerTeam[]> {
  const r = await playerCall<PlayerTeam[]>(token, `/api/views/${viewId}/teams`);
  if (!r.ok) {
    throw new Error(`getViewTeams failed for ${viewId} (${r.status}): ${r.text}`);
  }
  return r.data;
}

/** Create an additional team in an existing view, with one of Player's team roles if a role id is given. */
export async function createTeam(
  token: string,
  viewId: string,
  name: string,
  roleId?: string
): Promise<PlayerTeam> {
  const r = await playerCall<PlayerTeam>(token, `/api/views/${viewId}/teams`, {
    method: 'POST',
    body: roleId ? { name, roleId } : { name },
  });
  if (!r.ok) {
    throw new Error(`createTeam failed for "${name}" in view ${viewId} (${r.status}): ${r.text}`);
  }
  return r.data;
}

/**
 * Create a Player view template: a view marked `isTemplate`, which Player offers to clone and Blueprint offers on
 * a MSEL's Player tab. It has no teams; add them with {@link createTeam}. Pair every call with {@link deleteView}.
 */
export async function createTemplateView(
  token: string,
  name: string,
  description: string = `E2E seed data — ${name}`
): Promise<PlayerView> {
  const r = await playerCall<PlayerView>(token, '/api/views', {
    method: 'POST',
    body: { name, description, status: 'Active', isTemplate: true, createAdminTeam: false },
  });
  if (!r.ok) {
    throw new Error(`createTemplateView failed for "${name}" (${r.status}): ${r.text}`);
  }
  return r.data;
}

export interface PlayerTeamRole {
  id: string;
  name: string;
}

/** Player's team roles, such as Observer and View Admin. */
export async function getTeamRoles(token: string): Promise<PlayerTeamRole[]> {
  const r = await playerCall<PlayerTeamRole[]>(token, '/api/team-roles');
  if (!r.ok) {
    throw new Error(`getTeamRoles failed (${r.status}): ${r.text}`);
  }
  return r.data;
}

export interface PlayerApplication {
  id: string;
  name: string;
  url: string;
}

/** Add an application to a view. It shows to no team until {@link addApplicationToTeam}; deleting the view removes it. */
export async function createViewApplication(
  token: string,
  viewId: string,
  application: { name: string; url: string; icon?: string; embeddable?: boolean }
): Promise<PlayerApplication> {
  const r = await playerCall<PlayerApplication>(token, `/api/views/${viewId}/applications`, {
    method: 'POST',
    body: { viewId, embeddable: true, loadInBackground: false, ...application },
  });
  if (!r.ok) {
    throw new Error(`createViewApplication failed for "${application.name}" (${r.status}): ${r.text}`);
  }
  return r.data;
}

export interface PlayerApplicationTemplate {
  id: string;
  name: string;
  url: string;
}

/**
 * Create one of Player's own application templates, which Blueprint offers when a planner adds an application. Give
 * it a unique name, since Player refuses a name that is taken, and pair every call with
 * {@link deleteApplicationTemplate}.
 */
export async function createApplicationTemplate(
  token: string,
  template: { name: string; url: string; icon?: string; embeddable?: boolean }
): Promise<PlayerApplicationTemplate> {
  const r = await playerCall<PlayerApplicationTemplate>(token, '/api/application-templates', {
    method: 'POST',
    body: { embeddable: true, loadInBackground: false, ...template },
  });
  if (!r.ok) {
    throw new Error(`createApplicationTemplate failed for "${template.name}" (${r.status}): ${r.text}`);
  }
  return r.data;
}

/** Delete one of Player's application templates; one already gone is not an error. */
export async function deleteApplicationTemplate(token: string, id: string): Promise<void> {
  const r = await playerCall(token, `/api/application-templates/${id}`, { method: 'DELETE' });
  if (!r.ok && r.status !== 404) {
    throw new Error(`deleteApplicationTemplate failed for ${id} (${r.status}): ${r.text}`);
  }
}

/** Show a view's application to one of its teams, at the given place in the team's order. */
export async function addApplicationToTeam(
  token: string,
  teamId: string,
  applicationId: string,
  displayOrder: number
): Promise<void> {
  const r = await playerCall(token, `/api/teams/${teamId}/application-instances`, {
    method: 'POST',
    body: { teamId, applicationId, displayOrder },
  });
  if (!r.ok) {
    throw new Error(`addApplicationToTeam failed for team ${teamId} (${r.status}): ${r.text}`);
  }
}

/** A team's members. */
export async function getTeamUsers(token: string, teamId: string): Promise<PlayerUser[]> {
  const r = await playerCall<PlayerUser[]>(token, `/api/teams/${teamId}/users`);
  if (!r.ok) {
    throw new Error(`getTeamUsers failed for ${teamId} (${r.status}): ${r.text}`);
  }
  return r.data;
}

/** The files a view's teams have, as the view's Files page lists them. */
export async function getViewFiles(token: string, viewId: string): Promise<(PlayerFile & { teamIds: string[] })[]> {
  const r = await playerCall<(PlayerFile & { teamIds: string[] })[]>(
    token,
    `/api/views/${viewId}/files?includeAllViewFiles=true`
  );
  if (!r.ok) {
    throw new Error(`getViewFiles failed for ${viewId} (${r.status}): ${r.text}`);
  }
  return r.data;
}

export interface PlayerUser {
  id: string;
  name: string;
}

/**
 * Player's own user records — not Keycloak's. A user appears here the first time
 * they present a token (`UserClaimsService.ValidateUser` provisions them), so the
 * caller is always present; other users are only listed once they have signed in.
 * `name` is the display name, e.g. "Admin User" for the seed `admin` account.
 */
export async function getUsers(token: string): Promise<PlayerUser[]> {
  const r = await playerCall<PlayerUser[]>(token, '/api/users');
  if (!r.ok) {
    throw new Error(`getUsers failed (${r.status}): ${r.text}`);
  }
  return r.data;
}

/**
 * Provision the Player user record for whoever owns `token`, and return it.
 *
 * Player has no "create user" call a test can reach for another account: rows are
 * created by `UserClaimsService.ValidateUser` the first time a token is presented,
 * keyed by the token's `sub` (so the id matches Keycloak's) and named from its
 * `name` claim. Reading the user back is the cheapest request that does it, and
 * `GET api/users/{id}` is allowed for oneself, so this works with a plain user
 * token and no permissions at all.
 *
 * `userId` must be that user's own id — a token for someone else gets a 403.
 * Pair with {@link deletePlayerUser} (which does need an admin token).
 */
export async function provisionPlayerUser(token: string, userId: string): Promise<PlayerUser> {
  const r = await playerCall<PlayerUser>(token, `/api/users/${userId}`);
  if (!r.ok) {
    throw new Error(`provisionPlayerUser failed for ${userId} (${r.status}): ${r.text}`);
  }
  return r.data;
}

/**
 * Delete a Player user, including their team memberships. Tolerates 404 so it is
 * safe from a cleanup that may run twice, and warns rather than throws so a
 * cleanup failure cannot mask the test's own. Needs a token with ManageUsers.
 */
export async function deletePlayerUser(token: string, userId: string): Promise<void> {
  const r = await playerCall(token, `/api/users/${userId}`, { method: 'DELETE' });
  if (!r.ok && r.status !== 404) {
    console.warn(`deletePlayerUser failed for ${userId} (${r.status}): ${r.text}`);
  }
}

/**
 * Add a user to a team. The team must belong to a view the caller can manage, and
 * the user must already exist in Player (see {@link getUsers}).
 *
 * A user's *first* membership in a view becomes their primary team there, which is
 * what the VM API's presence broadcasts are scoped to — a console opened by a user
 * with no primary team in the view is reported to nobody.
 */
export async function addUserToTeam(token: string, teamId: string, userId: string): Promise<void> {
  const r = await playerCall(token, `/api/teams/${teamId}/users/${userId}`, { method: 'POST' });
  if (!r.ok) {
    throw new Error(`addUserToTeam failed for user ${userId} on team ${teamId} (${r.status}): ${r.text}`);
  }
}

export interface PlayerWebhookSubscription {
  id: string;
  name: string;
  callbackUri: string;
  clientId: string;
  /** Never the secret itself — the API returns `""` and reports its presence below. */
  clientSecret: string;
  clientSecretSet: boolean;
  /**
   * What went wrong the last time Player tried to deliver an event to
   * `callbackUri`, or null. Set on a refused connection, a token it could not get,
   * or any status that is not 200/202, and cleared on the next success — so it is
   * the deployment's own account of a webhook that is configured but not working,
   * and worth reading into the failure output of anything that waits on a delivery.
   */
  lastError: string | null;
  /** `["ViewCreated", "ViewDeleted"]` — names on the way out, in no fixed order. */
  eventTypes: string[];
}

export interface WebhookSubscriptionForm {
  name: string;
  /**
   * Where Player POSTs the event. Resolved by *Player's* process, not by the test
   * runner: a subscription is only useful if the API can reach the address itself.
   */
  callbackUri: string;
  /** The confidential Keycloak client Player gets its callback token as. */
  clientId: string;
  clientSecret: string;
  /** Names (`ViewCreated`) or numbers; the API accepts either. */
  eventTypes: string[];
}

/**
 * Subscribe a callback endpoint to Player's view events.
 *
 * Player's webhooks are not per-view and not per-user: one subscription makes the
 * API POST *every* view creation and deletion in the deployment to `callbackUri`
 * until it is deleted. So a test that creates one is changing deployment-wide
 * behaviour for as long as it holds it — create it as late as possible, delete it
 * in teardown, and expect other specs' views to be delivered through it meanwhile.
 *
 * Returns 200 (not 201) with the subscription, the secret blanked out. Needs the
 * `ManageWebhookSubscriptions` system permission.
 */
export async function createWebhookSubscription(
  token: string,
  form: WebhookSubscriptionForm
): Promise<PlayerWebhookSubscription> {
  const r = await playerCall<PlayerWebhookSubscription>(token, '/api/webhooks/subscribe', {
    method: 'POST',
    body: form,
  });
  if (!r.ok) {
    throw new Error(`createWebhookSubscription failed for "${form.name}" (${r.status}): ${r.text}`);
  }
  return r.data;
}

/**
 * Every webhook subscription in the deployment. There is no get-by-id, so this is
 * also how a single subscription is read back — filter on the id.
 */
export async function getWebhookSubscriptions(
  token: string
): Promise<PlayerWebhookSubscription[]> {
  const r = await playerCall<PlayerWebhookSubscription[]>(token, '/api/webhooks');
  if (!r.ok) {
    throw new Error(`getWebhookSubscriptions failed (${r.status}): ${r.text}`);
  }
  return r.data ?? [];
}

/**
 * Delete a webhook subscription. Tolerates 404 and warns rather than throws, as
 * with {@link deleteView} — and unlike most cleanup, this one is not optional: a
 * subscription left behind keeps every later view creation in the deployment
 * POSTing to an endpoint no test is watching.
 */
export async function deleteWebhookSubscription(token: string, id: string): Promise<void> {
  const r = await playerCall(token, `/api/webhooks/${id}`, { method: 'DELETE' });
  if (!r.ok && r.status !== 404) {
    console.warn(`deleteWebhookSubscription failed for ${id} (${r.status}): ${r.text}`);
  }
}

/**
 * Return true when the Player API is reachable and accepts a seeding token.
 *
 * Player is an optional service in some deployments, so a test whose
 * precondition is "Player is up" probes with this and then hands the result to
 * `requirePrecondition` — which skips locally but fails under CI, where the full
 * stack is supposed to be running. Never throws; any failure reads as
 * "unavailable".
 */
export async function isPlayerApiAvailable(): Promise<boolean> {
  try {
    const token = await getPlayerToken();
    const r = await playerCall(token, '/api/views');
    return r.ok;
  } catch {
    return false;
  }
}
