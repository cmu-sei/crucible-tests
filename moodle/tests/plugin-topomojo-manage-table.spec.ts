// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

// spec: moodle/moodle-test-plan.md

/**
 * Paging, initials filtering and page size on mod_topomojo's Manage Deployments table.
 *
 * The table is a Moodle flexible_table, so it pages and filters like the course
 * participants page. Nothing here deploys a lab: the seeded users only need to be
 * enrolled, which keeps the spec free of TopoMojo and VMs.
 */

import { Page } from '@playwright/test';
import { test, expect, Services } from '../fixtures';
import {
  cleanupMoodleTopomojoParticipants,
  connectMoodleDatabase,
  MoodleTopomojoParticipant,
  resolveMoodleLabActivityCmid,
  seedMoodleTopomojoParticipants,
} from '../db-helpers';

const USERS_TABLE = '.mod-topomojo-users-table';

// The seeder names every participant "E2E Deploy<n>", and the bulk-deploy specs seed
// into the same course and can run alongside this one. The participants are renamed
// to initials nothing else in the suite uses. Another run of this spec in a parallel
// worker (--repeat-each, a second shard) seeds its own pair under the same names, so
// the assertions below hold for however many such users the filter finds.
const FIRST_INITIAL = 'Q';
const LAST_INITIAL = 'Z';
const INITIALS = { tifirst: FIRST_INITIAL, tilast: LAST_INITIAL };

test.describe('mod_topomojo Manage Deployments table', () => {

  let cmid: number;
  let participants: MoodleTopomojoParticipant[] = [];

  test.beforeAll(async () => {
    cmid = await resolveMoodleLabActivityCmid('topomojo');
    participants = await seedMoodleTopomojoParticipants(cmid, 2);
    const client = await connectMoodleDatabase();
    try {
      for (const [index, participant] of participants.entries()) {
        await client.query('UPDATE mdl_user SET firstname = $1, lastname = $2 WHERE id = $3', [
          `${FIRST_INITIAL}table`,
          `${LAST_INITIAL}page${index + 1}`,
          participant.userId,
        ]);
      }
    } finally {
      await client.end();
    }
  });

  test.afterAll(async () => {
    await cleanupMoodleTopomojoParticipants(participants);
    participants = [];
  });

  async function open(page: Page, params: Record<string, string>): Promise<void> {
    const query = new URLSearchParams({ id: String(cmid), ...params });
    await page.goto(`${Services.Moodle}/mod/topomojo/manage.php?${query}`, {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });
    await expect(page.getByRole('heading', { name: 'Manage Deployments' })).toBeVisible();
  }

  const userRows = (page: Page) => page.locator(`${USERS_TABLE} tbody tr[data-userid]`);
  const emptyRows = (page: Page) => page.locator(`${USERS_TABLE} tbody tr.emptyrow`);

  /**
   * Checks every listed user has the chosen initials, read from their stored names
   * rather than the row text, because the filter tests firstname and lastname
   * separately and the displayed name's format is a site setting. A parallel run can
   * delete its own users between the page render and the query, so only the users
   * still present are checked.
   */
  async function expectOnlyChosenInitials(page: Page, why: string): Promise<void> {
    const ids = (await userRows(page).evaluateAll(rows => rows.map(row => row.getAttribute('data-userid'))))
      .map(Number);
    expect(ids.length, why).toBeGreaterThan(0);
    const client = await connectMoodleDatabase();
    try {
      const result = await client.query<{ id: string; firstname: string; lastname: string }>(
        'SELECT id, firstname, lastname FROM mdl_user WHERE id = ANY($1::bigint[])',
        [ids]
      );
      for (const user of result.rows) {
        expect(user.firstname.toUpperCase().startsWith(FIRST_INITIAL), `${why}: ${user.firstname}`).toBe(true);
        expect(user.lastname.toUpperCase().startsWith(LAST_INITIAL), `${why}: ${user.lastname}`).toBe(true);
      }
    } finally {
      await client.end();
    }
  }

  async function expectOwnParticipantsListed(page: Page): Promise<void> {
    for (const participant of participants) {
      await expect(page.locator(`${USERS_TABLE} tr[data-userid="${participant.userId}"]`)).toHaveCount(1);
    }
  }

  test('the initials bars narrow the table to matching users', async ({ moodleAdminPage: page }) => {
    await open(page, { perpage: '5000' });

    // Through the rendered bars, as an instructor would: each choice reloads the page.
    for (const [bar, initial] of [['firstinitial', FIRST_INITIAL], ['lastinitial', LAST_INITIAL]]) {
      await Promise.all([
        page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
        page.locator(`#${bar}_page-item_${initial} a`).click(),
      ]);
      await expect(page.locator(`#${bar}_page-item_${initial}`)).toHaveClass(/active/);
    }

    await expectOwnParticipantsListed(page);
    await expectOnlyChosenInitials(page, 'only users with the chosen initials are listed');
  });

  test('a page size smaller than the user count pages the table', async ({ moodleAdminPage: page }) => {
    await open(page, { ...INITIALS, perpage: '1', tsort: 'lastname', tdir: '4' });

    await expect(userRows(page)).toHaveCount(1);
    const first = await userRows(page).first().getAttribute('data-userid');

    // The initials bars use .pagination too; the paging bar is the nav Moodle labels "Page".
    // flexible_table prints it above and below the table.
    const pagingBar = page.getByRole('navigation', { name: 'Page', exact: true }).first();
    await expect(pagingBar).toBeVisible();
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
      pagingBar.getByRole('link', { name: /Page 2$/ }).click(),
    ]);

    // The page link must carry the filter and page size, not drop back to the full list.
    await expect(page.locator(`#firstinitial_page-item_${FIRST_INITIAL}`)).toHaveClass(/active/);
    await expect(page.locator(`#lastinitial_page-item_${LAST_INITIAL}`)).toHaveClass(/active/);
    await expect(userRows(page)).toHaveCount(1);
    await expectOnlyChosenInitials(page, 'page 2 keeps the initials filter');
    const second = await userRows(page).first().getAttribute('data-userid');
    expect(second, 'page 2 shows another user').not.toBe(first);
  });

  test('Show all lists every user without padding rows', async ({ moodleAdminPage: page }) => {
    await open(page, { ...INITIALS, perpage: '1' });

    // The link names the count, which is this run's pair plus any a parallel run seeded.
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
      page.getByRole('link', { name: /^Show all \d+$/ }).click(),
    ]);

    await expectOwnParticipantsListed(page);
    await expectOnlyChosenInitials(page, 'Show all keeps the initials filter');
    // flexible_table pads the last page with hidden rows up to the page size, which
    // for Show all would be thousands. The plugin caps the page at the user count.
    await expect(emptyRows(page)).toHaveCount(0);
  });

  test('an oversized page size is capped', async ({ moodleAdminPage: page }) => {
    await open(page, { ...INITIALS, perpage: '100000000' });

    await expectOwnParticipantsListed(page);
    await expect(emptyRows(page)).toHaveCount(0);
  });
});
