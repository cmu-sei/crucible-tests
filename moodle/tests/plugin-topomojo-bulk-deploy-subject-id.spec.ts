// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

// spec: moodle/moodle-test-plan.md

/**
 * The subject id a bulk-deployed player is registered under.
 *
 * TopoMojo stores a player's `subjectId` in a 36-character column. The plugin used
 * to send the part of the user's email address before the `@`, so a longer local
 * part made the gamespace POST fail with an opaque 500. Since mod_topomojo #111,
 * `player_identity::subject_id()` sends either the user's locked OAuth2 `sub` or a
 * UUIDv5 built from the site identifier and the Moodle user id. Both are 36
 * characters, whatever the email address.
 *
 * A seeded participant is a manual-auth user, so it always gets the UUIDv5. The test
 * gives it an email local part well past 36 characters, deploys to it, and reads the
 * player back from TopoMojo. It costs one VM, which is released in teardown.
 */

import { createHash } from 'crypto';
import { test, expect } from '../fixtures';
import {
  cleanupMoodleTopomojoParticipants,
  connectMoodleDatabase,
  getMoodleTopomojoActivity,
  getMoodleTopomojoAttempts,
  getMoodleTopomojoDeployments,
  MoodleTopomojoParticipant,
  resolveMoodleLabActivityCmid,
  seedMoodleTopomojoParticipants,
} from '../db-helpers';
import { queueMoodleTopomojoBulkDeploy, runMoodleAdhocTask } from '../cli-helpers';
import {
  deleteGamespace,
  getGamespacePlayers,
  getTopoMojoAdminToken,
  TOPOMOJO_ID_PATTERN,
} from '../../topomojo-helpers';

// These tests drive a live TopoMojo: each run registers a real gamespace and holds
// a real VM. One project is enough: what is under test is the plugin's server-side
// behaviour, not browser rendering.
test.skip(({ browserName }) => browserName !== 'chromium', 'live-VM test; runs on one project only');

const BULKDEPLOY_TASK = '\\mod_topomojo\\task\\bulkdeploy_run';

// Well past TopoMojo's 36-character subject id column.
const LONG_EMAIL_LOCAL_PART_LENGTH = 64;

// player_identity::NAMESPACE_UUID in mod_topomojo.
const PLAYER_NAMESPACE_UUID = '5c3f0e0a-8d2b-4b7e-9a61-2f4d8c7b1e93';

/** RFC 4122 UUIDv5, the same construction as player_identity::uuid_v5(). */
function uuidV5(namespace: string, name: string): string {
  const hash = createHash('sha1')
    .update(Buffer.from(namespace.replace(/-/g, ''), 'hex'))
    .update(name)
    .digest('hex');
  const version = ((parseInt(hash.slice(12, 16), 16) & 0x0fff) | 0x5000).toString(16).padStart(4, '0');
  const variant = ((parseInt(hash.slice(16, 20), 16) & 0x3fff) | 0x8000).toString(16).padStart(4, '0');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${version}-${variant}-${hash.slice(20, 32)}`;
}

async function getSiteIdentifier(): Promise<string> {
  const client = await connectMoodleDatabase();
  try {
    const result = await client.query<{ value: string }>(
      `SELECT value FROM mdl_config WHERE name = 'siteidentifier'`
    );
    if (result.rowCount !== 1) {
      throw new Error('mdl_config has no siteidentifier.');
    }
    return result.rows[0].value;
  } finally {
    await client.end();
  }
}

test.describe('mod_topomojo bulk deploy subject id', () => {
  test.describe.configure({ timeout: 10 * 60_000 });

  let topoToken: string;
  let seeded: MoodleTopomojoParticipant[] = [];

  test.afterEach(async () => {
    const gamespaceIds = await cleanupMoodleTopomojoParticipants(seeded);
    seeded = [];
    for (const gamespaceId of gamespaceIds) {
      await deleteGamespace(topoToken, gamespaceId);
    }
  });

  test('a long email address deploys under a 36-character subject id', async () => {
    const cmid = await resolveMoodleLabActivityCmid('topomojo');
    const activity = await getMoodleTopomojoActivity(cmid);
    topoToken = await getTopoMojoAdminToken();

    seeded = await seedMoodleTopomojoParticipants(cmid, 1, LONG_EMAIL_LOCAL_PART_LENGTH);
    const [participant] = seeded;
    const localPart = participant.email.split('@')[0];
    expect(localPart).toHaveLength(LONG_EMAIL_LOCAL_PART_LENGTH);

    queueMoodleTopomojoBulkDeploy(cmid, [participant.userId]);
    runMoodleAdhocTask(BULKDEPLOY_TASK);

    const deployments = await getMoodleTopomojoDeployments([activity.instanceId], [participant.userId]);
    expect(deployments).toHaveLength(1);
    expect(deployments[0].errorMessage, 'a long email address no longer fails the deploy').toBeNull();
    expect(deployments[0].gamespaceId).toMatch(TOPOMOJO_ID_PATTERN);

    const attempts = await getMoodleTopomojoAttempts(activity.instanceId, [participant.userId]);
    expect(attempts, 'the deploy should have created an attempt').toHaveLength(1);

    const expectedSubjectId = uuidV5(PLAYER_NAMESPACE_UUID, `${await getSiteIdentifier()}/${participant.userId}`);
    const players = await getGamespacePlayers(topoToken, deployments[0].gamespaceId!);
    expect(
      players.map(player => player.subjectId),
      'the player is registered under the UUIDv5 subject id, not the email address'
    ).toEqual([expectedSubjectId]);
    expect(expectedSubjectId).toHaveLength(36);
  });
});
