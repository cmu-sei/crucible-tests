// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

/**
 * TopoMojo API helpers for tests across Crucible apps.
 *
 * Lives at the repo root so Gameboard, Alloy, Steamfitter, etc., can share
 * the same workspace/challenge-creation flows. Tests that need a TopoMojo
 * workspace (for example, Gameboard challenges that link back to a TopoMojo
 * workspace id) create one here, exercise the scenario, then delete it.
 *
 * TopoMojo listens on http://localhost:5000 by default. The `topomojo.ui`
 * public OIDC client accepts password grants against the `crucible` realm.
 */

import { Services } from './shared-fixtures';
import { cachedUserToken, sharedRequestContext } from './api-cache';
export const TOPOMOJO_API_CANDIDATES = [
  process.env.TOPOMOJO_API_URL?.replace(/\/$/, ''),
  Services.TopoMojo.API,
].filter((x): x is string => !!x);

let _resolvedTopoApi: string | null = null;

export async function resolveTopoApiBase(): Promise<string> {
  if (_resolvedTopoApi) return _resolvedTopoApi;
  const ctx = await sharedRequestContext();
  {
    for (const candidate of TOPOMOJO_API_CANDIDATES) {
      try {
        // Unauthenticated ping should at least return a non-network-error HTTP code.
        const res = await ctx.fetch(`${candidate}/api/workspaces`, { timeout: 3000 });
        if (res.status() === 401 || res.ok()) {
          _resolvedTopoApi = candidate;
          return candidate;
        }
      } catch { /* try next */ }
    }
  }
  throw new Error(`Could not reach TopoMojo API at any of: ${TOPOMOJO_API_CANDIDATES.join(', ')}`);
}

/**
 * Acquire a TopoMojo-scoped bearer token using the `topomojo.ui` public client.
 * Default credentials are `admin`/`admin` (the seed Keycloak admin who is
 * granted the TopoMojo Creator role in the `crucible` realm).
 */
export async function getTopoMojoAdminToken(
  username: string = 'admin',
  password: string = 'admin'
): Promise<string> {
  return cachedUserToken('crucible', 'topomojo.ui', username, 'openid profile topomojo', () =>
    fetchTopoMojoToken(username, password)
  );
}

async function fetchTopoMojoToken(username: string, password: string): Promise<string> {
  const ctx = await sharedRequestContext();
  {
    const keycloak = Services.Keycloak.replace(/\/$/, '');
    const res = await ctx.post(
      `${keycloak}/realms/crucible/protocol/openid-connect/token`,
      {
        form: {
          client_id: 'topomojo.ui',
          grant_type: 'password',
          username,
          password,
          scope: 'openid profile topomojo',
        },
      }
    );
    if (!res.ok()) {
      throw new Error(`TopoMojo token request failed (${res.status()}): ${await res.text()}`);
    }
    const data = await res.json();
    return data.access_token as string;
  }
}

interface ApiOpts {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  body?: any;
  query?: Record<string, string | number | boolean | undefined>;
  headers?: Record<string, string>;
}

async function tmCall<T = any>(
  token: string,
  path: string,
  opts: ApiOpts = {}
): Promise<{ ok: boolean; status: number; data: T; text: string }> {
  const base = await resolveTopoApiBase();
  const url = new URL(`${base}${path}`);
  if (opts.query) {
    for (const [k, v] of Object.entries(opts.query)) {
      if (v !== undefined) url.searchParams.append(k, String(v));
    }
  }
  const ctx = await sharedRequestContext();
  {
    const res = await ctx.fetch(url.toString(), {
      method: opts.method ?? 'GET',
      headers: { Authorization: `Bearer ${token}`, ...opts.headers },
      data: opts.body,
    });
    const text = await res.text();
    let data: any;
    try { data = text ? JSON.parse(text) : undefined; } catch { /* non-JSON */ }
    return { ok: res.ok(), status: res.status(), data, text };
  }
}

export interface CreatedWorkspace {
  id: string;
  name: string;
  audience: string | null;
}

export interface CreateWorkspaceOptions {
  name?: string;
  description?: string;
  /**
   * Space-separated audience tokens. For Gameboard to see this workspace,
   * include `gameboard`. Defaults to `gameboard everyone`. Pass an empty
   * string or null to explicitly leave the workspace audience blank (so
   * Gameboard cannot see it — useful for permission-restriction tests).
   */
  audience?: string | null;
  author?: string;
  tags?: string;
  /**
   * Challenge spec JSON string (YAML-derived). If omitted, the workspace has
   * no challenge content but still exists and is addressable by id.
   */
  challenge?: string;
  durationMinutes?: number;
}

/**
 * Create a workspace via the TopoMojo API. Returns the workspace id —
 * pair every call with `deleteWorkspace` in test teardown.
 *
 * After creation, this helper also PUTs the full workspace body so that
 * `audience` is applied (POST /api/workspace uses a subset of fields and
 * does not always persist the `audience` field reliably).
 */
export async function createWorkspace(
  token: string,
  opts: CreateWorkspaceOptions = {}
): Promise<CreatedWorkspace> {
  const name = opts.name ?? `TestWorkspace-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  // Default audience includes `gameboard` so Gameboard can discover it.
  const audience = opts.audience === undefined ? 'gameboard everyone' : (opts.audience ?? '');

  const createBody = {
    name,
    description: opts.description ?? 'Automated test workspace; deleted on teardown.',
    tags: opts.tags ?? 'test',
    audience,
    author: opts.author ?? 'Crucible Tests',
    challenge: opts.challenge ?? '',
    document: '',
    templateScope: '',
    templateLimit: 3,
  };

  const createRes = await tmCall<any>(token, '/api/workspace', {
    method: 'POST',
    body: createBody,
  });
  if (!createRes.ok) {
    throw new Error(`createWorkspace failed (${createRes.status}): ${createRes.text}`);
  }
  const id = createRes.data.id as string;

  // Apply full settings via PUT so audience/duration are persisted.
  const putBody = {
    id,
    name,
    description: createBody.description,
    tags: createBody.tags,
    author: createBody.author,
    audience,
    templateScope: '',
    templateLimit: 3,
    durationMinutes: opts.durationMinutes ?? 60,
  };
  const putRes = await tmCall(token, '/api/workspace', {
    method: 'PUT',
    body: putBody,
  });
  if (!putRes.ok) {
    // Not fatal — keep the workspace and return what we have. Some Topomojo
    // builds make PUT fields strict.
    console.warn(`createWorkspace PUT settings returned ${putRes.status}: ${putRes.text}`);
  }

  return { id, name, audience: audience || null };
}

export async function deleteWorkspace(token: string, workspaceId: string): Promise<void> {
  const r = await tmCall(token, `/api/workspace/${workspaceId}`, { method: 'DELETE' });
  if (!r.ok && r.status !== 404) {
    console.warn(`deleteWorkspace(${workspaceId}) returned ${r.status}`);
  }
}

/**
 * Replace a workspace's markdown document. The API binds the body as a JSON string,
 * so the markdown is sent JSON-encoded.
 */
export async function setWorkspaceDocument(token: string, workspaceId: string, markdown: string): Promise<void> {
  const r = await tmCall(token, `/api/document/${workspaceId}`, {
    method: 'PUT',
    body: JSON.stringify(markdown),
    headers: { 'Content-Type': 'application/json' },
  });
  if (!r.ok) {
    throw new Error(`setWorkspaceDocument(${workspaceId}) failed (${r.status}): ${r.text}`);
  }
}

/** Read a workspace's markdown document ('' when it has none). */
export async function getWorkspaceDocument(token: string, workspaceId: string): Promise<string> {
  const r = await tmCall(token, `/api/document/${workspaceId}`);
  if (!r.ok) {
    throw new Error(`getWorkspaceDocument(${workspaceId}) failed (${r.status}): ${r.text}`);
  }
  // The API returns the markdown as text/plain.
  return r.text;
}

export interface TopoMojoUser {
  id: string;
  name: string;
  role: string;
}

/**
 * Create a TopoMojo user record directly (admin only), the way the admin user
 * browser's "create" link does. No Keycloak account is involved. Pair every call
 * with `deleteTopoMojoUser` in teardown.
 */
export async function createTopoMojoUser(token: string, name: string): Promise<TopoMojoUser> {
  const r = await tmCall<TopoMojoUser>(token, '/api/user', { method: 'POST', body: { name } });
  if (!r.ok || !r.data?.id) {
    throw new Error(`createTopoMojoUser(${name}) failed (${r.status}): ${r.text}`);
  }
  return r.data;
}

export async function getTopoMojoUser(token: string, userId: string): Promise<TopoMojoUser> {
  const r = await tmCall<TopoMojoUser>(token, `/api/user/${userId}`);
  if (!r.ok || !r.data) {
    throw new Error(`getTopoMojoUser(${userId}) failed (${r.status}): ${r.text}`);
  }
  return r.data;
}

/** Tolerates 404 so teardown is safe to call unconditionally. */
export async function deleteTopoMojoUser(token: string, userId: string): Promise<void> {
  const r = await tmCall(token, `/api/user/${userId}`, { method: 'DELETE' });
  if (!r.ok && r.status !== 404) {
    console.warn(`deleteTopoMojoUser(${userId}) returned ${r.status}: ${r.text}`);
  }
}

/**
 * Write a challenge spec into a workspace. The challenge spec is typically
 * authored as YAML in the TopoMojo UI Challenge tab but is stored as a JSON
 * string on the workspace. For simple tests we can store any arbitrary JSON
 * shape (Gameboard only cares that the workspace exists and has an id).
 */
export async function setWorkspaceChallenge(
  token: string,
  workspaceId: string,
  challengeJson: object
): Promise<void> {
  const r = await tmCall(token, `/api/challenge/${workspaceId}`, {
    method: 'PUT',
    body: challengeJson,
  });
  if (!r.ok) {
    throw new Error(`setWorkspaceChallenge(${workspaceId}) failed (${r.status}): ${r.text}`);
  }
}

/**
 * Set the workspace's `audience` tokens (space-separated). Include `gameboard`
 * to make it visible to Gameboard's challenge search; omit `gameboard` (or
 * set to empty) to restrict visibility.
 */
export async function setWorkspaceAudience(
  token: string,
  workspaceId: string,
  audience: string
): Promise<void> {
  // Fetch current workspace, then PUT back with updated audience.
  const cur = await tmCall<any>(token, `/api/workspace/${workspaceId}`);
  if (!cur.ok) {
    throw new Error(`Could not fetch workspace ${workspaceId} (${cur.status}): ${cur.text}`);
  }
  const body = {
    id: workspaceId,
    name: cur.data.name,
    description: cur.data.description,
    tags: cur.data.tags,
    author: cur.data.author,
    audience,
    templateScope: cur.data.templateScope,
    templateLimit: cur.data.templateLimit,
    durationMinutes: cur.data.durationMinutes ?? 60,
  };
  const r = await tmCall(token, '/api/workspace', { method: 'PUT', body });
  if (!r.ok) {
    throw new Error(`setWorkspaceAudience failed (${r.status}): ${r.text}`);
  }
}

/** One question of a challenge variant, as TopoMojo authored it. */
export interface TopoMojoChallengeQuestion {
  text: string;
  answer: string;
  weight?: number;
  [key: string]: unknown;
}

/** A variant of a challenge. `mod_topomojo` imports one of these per deployed gamespace. */
export interface TopoMojoChallengeVariant {
  text?: string;
  sections?: { name?: string; questions?: TopoMojoChallengeQuestion[] }[];
}

export interface TopoMojoChallengeSpec {
  text?: string;
  /** Substitutions resolved at deploy time. When non-empty a variant's stored answer is only a template. */
  transforms?: unknown[];
  variants?: TopoMojoChallengeVariant[];
}

/**
 * The challenge spec a workspace holds, which is the authoring source for every
 * answer a gamespace deployed from it will grade against.
 *
 * The workspace GET returns `challenge` as a JSON *string* rather than an object —
 * it is stored that way, as `setWorkspaceChallenge` notes — so it is parsed here.
 */
export async function getWorkspaceChallengeSpec(
  token: string,
  workspaceId: string
): Promise<TopoMojoChallengeSpec> {
  const r = await tmCall<any>(token, `/api/workspace/${workspaceId}`);
  if (!r.ok || !r.data) {
    throw new Error(`getWorkspaceChallengeSpec(${workspaceId}) failed (${r.status}): ${r.text}`);
  }
  const challenge = r.data.challenge;
  if (!challenge) {
    throw new Error(`Workspace ${workspaceId} has no challenge spec.`);
  }
  return typeof challenge === 'string' ? JSON.parse(challenge) : challenge;
}

/**
 * The questions of one variant, in the order `qorder` counts them.
 *
 * Flattened across the variant's sections and 1-based, matching how
 * `mod_topomojo\questionmanager` assigns qorder at import: indexing a single
 * section instead would place a question in a multi-section challenge wrongly.
 *
 * @param variant 1-based, as the plugin stores it.
 */
export function challengeQuestionsForVariant(
  spec: TopoMojoChallengeSpec,
  variant: number
): TopoMojoChallengeQuestion[] {
  const variants = spec.variants ?? [];
  const chosen = variants[variant - 1];
  if (!chosen) {
    throw new Error(`Challenge has no variant ${variant}; it has ${variants.length}.`);
  }
  return (chosen.sections ?? []).flatMap(section => section.questions ?? []);
}

export async function listWorkspaces(
  token: string,
  query: { term?: string; aud?: string; take?: number } = {}
): Promise<any[]> {
  const r = await tmCall<any[]>(token, '/api/workspaces', { query });
  if (!r.ok) {
    throw new Error(`listWorkspaces failed (${r.status}): ${r.text}`);
  }
  return r.data ?? [];
}

/**
 * A gamespace as TopoMojo reports it. Only the fields mod_topomojo's bulk-deploy
 * launcher reads are typed; the API returns considerably more.
 */
export interface TopoMojoGamespace {
  id: string;
  isActive?: boolean;
  /** ISO 8601 with a fractional-second component, e.g. `2026-09-09T22:47:26.0021833+00:00`. */
  expirationTime?: string | null;
  /**
   * Only ever populated by `POST /api/gamespace`, which mints a one-time ticket
   * token and embeds it in the URL. The GET never sets it, so a poll response
   * always reports null here.
   */
  launchpointUrl?: string | null;
  /** 0-based. mod_topomojo stores `variant + 1`. */
  variant?: number;
  vms?: unknown[];
  [key: string]: unknown;
}

export interface RegisterGamespaceOptions {
  workspaceId: string;
  /** 0 means "no limit was requested". Maps to the payload's `maxMinutes`. */
  maxMinutes?: number;
  maxAttempts?: number;
  points?: number;
  /** 0 asks TopoMojo to pick a variant at random. */
  variant?: number;
  subjectId?: string;
  subjectName?: string;
}

/**
 * Register and start a gamespace, mirroring the payload
 * `mod_topomojo\local\bulkdeploy\payload_builder::build()` sends. Pair every
 * call with `deleteGamespace` in test teardown — a live gamespace holds real VMs.
 */
export async function registerGamespace(
  token: string,
  opts: RegisterGamespaceOptions
): Promise<TopoMojoGamespace> {
  const subjectId = opts.subjectId ?? `e2e-${Date.now()}`;
  const body = {
    resourceId: opts.workspaceId,
    startGamespace: true,
    allowPreview: false,
    allowReset: false,
    maxAttempts: opts.maxAttempts ?? 0,
    maxMinutes: opts.maxMinutes ?? 30,
    points: opts.points ?? 100,
    variant: opts.variant ?? 0,
    players: [{ subjectId, subjectName: opts.subjectName ?? subjectId }],
  };
  const r = await tmCall<TopoMojoGamespace>(token, '/api/gamespace', { method: 'POST', body });
  if (!r.ok || !r.data?.id) {
    throw new Error(`registerGamespace(${opts.workspaceId}) failed (${r.status}): ${r.text}`);
  }
  return r.data;
}

/** Reads a gamespace back, the way the bulk-deploy wait phase polls it. */
export async function getGamespace(token: string, gamespaceId: string): Promise<TopoMojoGamespace> {
  const r = await tmCall<TopoMojoGamespace>(token, `/api/gamespace/${gamespaceId}`);
  if (!r.ok || !r.data) {
    throw new Error(`getGamespace(${gamespaceId}) failed (${r.status}): ${r.text}`);
  }
  return r.data;
}

/**
 * Tears a gamespace down and releases its VMs. Tolerates 404 so teardown is
 * safe to call unconditionally.
 */
export async function deleteGamespace(token: string, gamespaceId: string): Promise<void> {
  const r = await tmCall(token, `/api/gamespace/${gamespaceId}`, { method: 'DELETE' });
  if (!r.ok && r.status !== 404) {
    console.warn(`deleteGamespace(${gamespaceId}) returned ${r.status}: ${r.text}`);
  }
}

/**
 * Polls until the gamespace reports itself active with at least one VM — the
 * same readiness condition `launcher::wait_phase()` waits on.
 */
export async function waitForGamespaceReady(
  token: string,
  gamespaceId: string,
  timeoutMs: number = 180_000,
  intervalMs: number = 5_000
): Promise<TopoMojoGamespace> {
  const deadline = Date.now() + timeoutMs;
  let last: TopoMojoGamespace | undefined;
  while (Date.now() < deadline) {
    last = await getGamespace(token, gamespaceId);
    if (last.isActive && Array.isArray(last.vms) && last.vms.length > 0) {
      return last;
    }
    await new Promise(resolve => setTimeout(resolve, intervalMs));
  }
  throw new Error(
    `Gamespace ${gamespaceId} was not ready within ${timeoutMs}ms `
    + `(last seen isActive=${last?.isActive}, vms=${Array.isArray(last?.vms) ? last?.vms.length : 'none'})`
  );
}

// ── Templates ────────────────────────────────────────────────────────────────

export interface TopoMojoTemplate {
  id: string;
  name: string;
  workspaceId?: string | null;
  isLinked?: boolean;
}

export interface TopoMojoTemplateDetail {
  id: string;
  name: string;
  description?: string;
  audience?: string;
  networks?: string;
  guestinfo?: string;
  detail: string;
  isPublished?: boolean;
}

/**
 * Create a stock template (admin only) with the given Detail JSON. On Proxmox,
 * `Template` in the Detail names the PVE template vm the template clones from.
 *
 * Pair every call with `deleteStockTemplate` in teardown when `Template` names a template
 * VM the deployment owns, otherwise `deleteTemplate`.
 */
export async function createStockTemplate(
  token: string,
  name: string,
  detail: object
): Promise<TopoMojoTemplateDetail> {
  const r = await tmCall<TopoMojoTemplateDetail>(token, '/api/template-detail', {
    method: 'POST',
    body: { name, description: 'Automated test template; deleted on teardown.', networks: 'lan', detail: JSON.stringify(detail) },
  });
  if (!r.ok) {
    throw new Error(`createStockTemplate failed (${r.status}): ${r.text}`);
  }
  return r.data;
}

/**
 * Delete a template. On Proxmox this deletes the template VM only when the template owns it
 * (an unlinked workspace copy); a stock template's shared base is left alone.
 */
export async function deleteTemplate(token: string, templateId: string): Promise<void> {
  const r = await tmCall(token, `/api/template/${templateId}`, { method: 'DELETE' });
  // A template that's already gone answers 400 with a ResourceNotFound validation error.
  if (!r.ok && r.status !== 404 && !(r.status === 400 && r.text.includes('ResourceNotFound'))) {
    throw new Error(`deleteTemplate(${templateId}) returned ${r.status}: ${r.text}`);
  }
}

/**
 * Delete a stock template that points at a template VM the deployment owns, such as a global
 * Proxmox base, without any chance of deleting that VM.
 *
 * TopoMojo releases before the Proxmox delete guard destroyed the template VM a stock
 * template names when the template was deleted. Repointing `Template` at a name no VM has
 * first makes this cleanup safe against those releases too. Use `deleteTemplate` when the
 * delete itself is the behavior under test.
 */
export async function deleteStockTemplate(token: string, templateId: string): Promise<void> {
  const cur = await tmCall<TopoMojoTemplateDetail>(token, `/api/template-detail/${templateId}`);
  if (cur.status === 404 || (cur.status === 400 && cur.text.includes('ResourceNotFound'))) {
    return;
  }
  if (!cur.ok) {
    throw new Error(`deleteStockTemplate: could not load ${templateId} (${cur.status}): ${cur.text}`);
  }

  const detail = JSON.parse(cur.data.detail || '{}');
  detail.Template = `crucible-tests-deleted-${templateId}`;
  const put = await tmCall(token, '/api/template-detail', {
    method: 'PUT',
    body: { ...cur.data, detail: JSON.stringify(detail) },
  });
  if (!put.ok) {
    // Never fall through to the delete: on an older release it would destroy the base.
    throw new Error(`deleteStockTemplate: could not repoint ${templateId} (${put.status}): ${put.text}`);
  }

  await deleteTemplate(token, templateId);
}

/** Clone a template (admin only). The clone is unlinked and unpublished. */
export async function cloneTemplate(token: string, templateId: string, name?: string): Promise<TopoMojoTemplateDetail> {
  const r = await tmCall<TopoMojoTemplateDetail>(token, '/api/template/clone', {
    method: 'POST',
    body: { id: templateId, name },
  });
  if (!r.ok) {
    throw new Error(`cloneTemplate failed (${r.status}): ${r.text}`);
  }
  return r.data;
}

/** A template's Detail, parsed. */
export async function getTemplateDetail(token: string, templateId: string): Promise<{ meta: TopoMojoTemplateDetail; detail: any }> {
  const r = await tmCall<TopoMojoTemplateDetail>(token, `/api/template-detail/${templateId}`);
  if (!r.ok) {
    throw new Error(`getTemplateDetail(${templateId}) failed (${r.status}): ${r.text}`);
  }
  return { meta: r.data, detail: JSON.parse(r.data.detail || '{}') };
}

/** Add a stock template to a workspace as a linked template. */
export async function linkTemplate(token: string, templateId: string, workspaceId: string): Promise<TopoMojoTemplate> {
  const r = await tmCall<TopoMojoTemplate>(token, '/api/template', {
    method: 'POST',
    body: { templateId, workspaceId },
  });
  if (!r.ok) {
    throw new Error(`linkTemplate failed (${r.status}): ${r.text}`);
  }
  return r.data;
}

/** Unlink a workspace template so it gets its own copy of the parent's disk. */
export async function unlinkTemplate(token: string, templateId: string, workspaceId: string): Promise<TopoMojoTemplate> {
  const r = await tmCall<TopoMojoTemplate>(token, '/api/template/unlink', {
    method: 'POST',
    body: { templateId, workspaceId },
  });
  if (!r.ok) {
    throw new Error(`unlinkTemplate failed (${r.status}): ${r.text}`);
  }
  return r.data;
}

/**
 * Initialize a template's disks. On Proxmox an unlinked template's Initialize makes
 * its full-clone copy of the parent template vm, and returns once the clone is done.
 */
export async function initializeTemplate(token: string, templateId: string): Promise<number> {
  const r = await tmCall<number>(token, `/api/vm-template/${templateId}`, { method: 'PUT' });
  if (!r.ok) {
    throw new Error(`initializeTemplate(${templateId}) failed (${r.status}): ${r.text}`);
  }
  return r.data;
}

export interface TemplateSource {
  name: string;
  isGlobal: boolean;
  workspaceId?: string | null;
  workspaceName?: string | null;
  templateName?: string | null;
  created?: string | null;
  modified?: string | null;
}

export interface TemplateSourceReport {
  /** False while the API's Core__EnableTemplateSources is off (the default); sources is then empty. */
  enabled: boolean;
  /** Template Detail field the names go in: "disks" (vSphere) or "template" (Proxmox). */
  field: 'disks' | 'template';
  sources: TemplateSource[];
}

/** Optional admin features the TopoMojo API has turned on. */
export interface AdminFeatures {
  /** Core__EnableTemplateSources: the admin Disks tab. */
  templateSources: boolean;
}

export async function getAdminFeatures(token: string): Promise<AdminFeatures> {
  const r = await tmCall<AdminFeatures>(token, '/api/admin/features');
  if (!r.ok) {
    throw new Error(`getAdminFeatures failed (${r.status}): ${r.text}`);
  }
  return r.data;
}

/** The Disks tab is off unless the deployment sets Core__EnableTemplateSources=true. */
export const TEMPLATE_SOURCES_OFF =
  'the TopoMojo API has the Disks tab turned off; set Core__EnableTemplateSources=true to run this';

/** What the admin Disks page lists: disks or template vms a template can deploy from. */
export async function getTemplateSources(token: string): Promise<TemplateSourceReport> {
  const r = await tmCall<TemplateSourceReport>(token, '/api/admin/template-sources');
  if (!r.ok) {
    throw new Error(`getTemplateSources failed (${r.status}): ${r.text}`);
  }
  return r.data;
}
