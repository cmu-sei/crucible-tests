// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

/**
 * Direct Postgres access for MSEL state that only Blueprint's integration pipeline sets.
 *
 * Since blueprint.api #205 a MSEL's Pushing, Pulling and Deployed statuses, its integration IDs
 * (Player view, Gallery, CITE, Caster), its MSEL runs and its integration status are server-owned:
 * a create or edit that moves a MSEL into or out of a pipeline status is a 409, and the
 * integration fields are not on the create or edit requests at all. A real push reaches
 * Deployed, but it cannot hold a MSEL mid-push or in a failed push, and specs that only render
 * a deployed MSEL do not need the Player view a push creates. Those specs seed the state here.
 *
 * Specs that exercise the pipeline itself push for real (see caster-helpers.ts and
 * launch-and-join-workflows/launch-by-invitation-player-view.spec.ts).
 */

import { execSync } from 'child_process';
import { randomUUID } from 'crypto';
import { Client } from 'pg';

let postgresPassword: string | undefined;

function getPostgresPassword(): string {
  if (postgresPassword) {
    return postgresPassword;
  }

  if (process.env.CRUCIBLE_POSTGRES_PASSWORD) {
    postgresPassword = process.env.CRUCIBLE_POSTGRES_PASSWORD;
    return postgresPassword;
  }

  const output = execSync(
    `docker inspect crucible-postgres --format='{{range .Config.Env}}{{println .}}{{end}}'`,
    { encoding: 'utf8' }
  );
  const passwordLine = output.split('\n').find(line => line.startsWith('POSTGRES_PASSWORD='));
  if (!passwordLine) {
    throw new Error('POSTGRES_PASSWORD is not configured on the crucible-postgres container.');
  }

  postgresPassword = passwordLine.substring('POSTGRES_PASSWORD='.length);
  return postgresPassword;
}

let postgresPort: number | undefined;

/**
 * Resolves the host port Postgres is published on.
 *
 * Aspire assigns the host side of the mapping at startup, so it is not always 5432 and can
 * change between runs of the AppHost. `docker port` reports whatever it is now.
 */
function getPostgresPort(): number {
  if (postgresPort) {
    return postgresPort;
  }

  if (process.env.CRUCIBLE_POSTGRES_PORT) {
    postgresPort = Number(process.env.CRUCIBLE_POSTGRES_PORT);
    return postgresPort;
  }

  const output = execSync('docker port crucible-postgres 5432/tcp', { encoding: 'utf8' });
  // One line per published address, e.g. "127.0.0.1:5432".
  const match = output.split('\n').map(line => line.trim()).find(line => /:\d+$/.test(line));
  if (!match) {
    throw new Error(`Could not determine the published Postgres port from: ${output.trim()}`);
  }

  postgresPort = Number(match.slice(match.lastIndexOf(':') + 1));
  return postgresPort;
}

async function connectBlueprintDatabase(): Promise<Client> {
  const client = new Client({
    // 127.0.0.1 rather than localhost: the mapping is published on the IPv4 loopback only,
    // and localhost can resolve to ::1 first.
    host: process.env.CRUCIBLE_POSTGRES_HOST || '127.0.0.1',
    port: getPostgresPort(),
    user: 'postgres',
    password: getPostgresPassword(),
    database: process.env.BLUEPRINT_DB || 'blueprint',
  });
  await client.connect();
  return client;
}

let workerClient: Promise<Client> | undefined;

/**
 * This worker's one connection, opened on first use and reused for every later query (pg
 * queues concurrent queries on a client). A connection that errors or ends is dropped, so the
 * next call reconnects. The worker process exiting closes it.
 */
function blueprintDatabase(): Promise<Client> {
  if (!workerClient) {
    const connecting = connectBlueprintDatabase().then(
      (client) => {
        const drop = () => {
          if (workerClient === connecting) workerClient = undefined;
        };
        client.on('error', drop);
        client.on('end', drop);
        return client;
      },
      (error) => {
        workerClient = undefined;
        throw error;
      }
    );
    workerClient = connecting;
  }
  return workerClient;
}

/** `MselItemStatus` values as Blueprint stores them (Blueprint.Api.Data/Enumerations.cs). */
const MSEL_STATUS = {
  Pending: 0,
  Entered: 10,
  Approved: 20,
  Complete: 30,
  Pushing: 35,
  Pulling: 36,
  Deployed: 40,
  Archived: 50,
} as const;

export type MselStatus = keyof typeof MSEL_STATUS;

export interface MselIntegrationState {
  status?: MselStatus;
  /** Any GUID; Blueprint only checks it for non-null unless something calls Player with it. */
  playerViewId?: string | null;
  /** e.g. 'Pushing Integrations' or 'ERROR: ...'; null clears it. */
  integrationStatus?: string | null;
  /** Whether the MSEL's automation is paused, as a facilitator's Pause Automation leaves it. */
  automationPaused?: boolean;
  /** Whether the MSEL uses Player; the Info tab offers Remove Integrations only to a MSEL that uses an application. */
  usePlayer?: boolean;
  /** Whether a move's or group's start moves the MSEL's Gallery exhibit. */
  useGallery?: boolean;
  /** Any GUID: a start then asks Gallery to move an exhibit it does not have, which it refuses. */
  galleryExhibitId?: string | null;
}

async function updateMselIntegrationState(
  mselId: string,
  state: MselIntegrationState
): Promise<number> {
  const sets: string[] = [];
  const values: unknown[] = [];
  const set = (column: string, value: unknown) => {
    values.push(value);
    sets.push(`${column} = $${values.length}`);
  };
  if (state.status !== undefined) set('status', MSEL_STATUS[state.status]);
  if (state.playerViewId !== undefined) set('player_view_id', state.playerViewId);
  if (state.integrationStatus !== undefined) set('integration_status', state.integrationStatus);
  if (state.automationPaused !== undefined) set('automation_paused', state.automationPaused);
  if (state.usePlayer !== undefined) set('use_player', state.usePlayer);
  if (state.useGallery !== undefined) set('use_gallery', state.useGallery);
  if (state.galleryExhibitId !== undefined) set('gallery_exhibit_id', state.galleryExhibitId);
  if (sets.length === 0) return 0;

  values.push(mselId);
  const client = await blueprintDatabase();
  const result = await client.query(
    `UPDATE msels SET ${sets.join(', ')} WHERE id = $${values.length}`,
    values
  );
  return result.rowCount ?? 0;
}

/**
 * Write a MSEL's pipeline-owned state directly, as a push or pull would have left it. Only the
 * fields given are changed. Blueprint reads the row fresh on every request, so the next page
 * load or API read sees it; a page already open is not told (no SignalR update is sent).
 */
export async function setMselIntegrationState(
  mselId: string,
  state: MselIntegrationState
): Promise<void> {
  if ((await updateMselIntegrationState(mselId, state)) !== 1) {
    throw new Error(`setMselIntegrationState: MSEL ${mselId} not found`);
  }
}

// MselRunStatus in Blueprint.Api.Data/Enumerations.cs
const MSEL_RUN_STATUS = {
  Active: 20,
  Removed: 40,
  Cancelled: 60,
} as const;

/**
 * Put a seeded MSEL back to an ordinary Approved MSEL with no integrations, so deleting it does
 * not queue a pull against a Player view the test created and is cleaning up itself. Its open
 * MSEL run is closed, as Remove Integrations closes it, so its automation belongs to no run. A
 * MSEL that is already gone is left alone, so this is safe in teardown.
 */
export async function clearMselIntegrationState(mselId: string): Promise<void> {
  await updateMselIntegrationState(mselId, {
    status: 'Approved',
    playerViewId: null,
    integrationStatus: null,
    automationPaused: false,
    useGallery: false,
    galleryExhibitId: null,
  });
  const client = await blueprintDatabase();
  await client.query(
    `UPDATE msel_runs SET status = $1, actual_end_time = now()
       WHERE msel_id = $2 AND status NOT IN ($3, $4)`,
    [MSEL_RUN_STATUS.Removed, mselId, MSEL_RUN_STATUS.Removed, MSEL_RUN_STATUS.Cancelled]
  );
}

/**
 * Mark a seeded MSEL deployed, in an Active MSEL run of its own, as a completed push leaves it, so
 * its automation tasks can run and its Facilitator View offers its actions: a MSEL's automation
 * belongs to its Active run. Any run still open is closed first, as a MSEL has one open run at
 * most. No Player view is made, so only tasks that need none (an http task) run. Pair it with
 * `clearMselIntegrationState` before deleting the MSEL. Returns the MSEL run's id.
 */
export async function deployMselForAutomation(
  mselId: string,
  opts: { paused?: boolean } = {}
): Promise<string> {
  const runId = randomUUID();
  const client = await blueprintDatabase();
  await client.query(
    `UPDATE msel_runs SET status = $1, actual_end_time = now()
       WHERE msel_id = $2 AND status NOT IN ($3, $4)`,
    [MSEL_RUN_STATUS.Removed, mselId, MSEL_RUN_STATUS.Removed, MSEL_RUN_STATUS.Cancelled]
  );
  const inserted = await client.query(
    `INSERT INTO msel_runs (id, msel_id, status, actual_start_time, date_created, created_by)
       SELECT $1, id, $2, now(), now(), created_by FROM msels WHERE id = $3`,
    [runId, MSEL_RUN_STATUS.Active, mselId]
  );
  if (inserted.rowCount !== 1) {
    throw new Error(`deployMselForAutomation: MSEL ${mselId} not found`);
  }
  // paused in the same write that deploys it, so the scheduler never sees it deployed and running
  await setMselIntegrationState(mselId, { status: 'Deployed', automationPaused: opts.paused ?? false });
  return runId;
}
