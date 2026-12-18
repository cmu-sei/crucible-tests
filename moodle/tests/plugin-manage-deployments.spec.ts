// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

// spec: moodle/moodle-test-plan.md

import { Locator, Page } from '@playwright/test';
import { test, expect, Services } from '../fixtures';
import {
  cleanupMoodleCrucibleParticipant,
  cleanupMoodleTopomojoParticipants,
  MoodleCrucibleParticipant,
  MoodleLabModule,
  resolveMoodleLabActivityCmid,
  seedMoodleCrucibleParticipant,
  seedMoodleTopomojoParticipants,
} from '../db-helpers';

// The two plugins do not agree on the script name, so the path is built per
// plugin rather than from the module alone.
const managePages: { name: string; module: MoodleLabModule; script: string; table: string }[] = [
  {
    name: 'Crucible',
    module: 'crucible',
    script: 'manage_deployments.php',
    table: '.mod-crucible-users-table',
  },
  {
    name: 'TopoMojo',
    module: 'topomojo',
    script: 'manage.php',
    table: '.mod-topomojo-users-table',
  },
];

const crucibleManagePage = managePages.find(managePage => managePage.module === 'crucible')!;

async function openManagePage(page: Page, managePage: { module: MoodleLabModule; script: string }): Promise<void> {
  const cmid = await resolveMoodleLabActivityCmid(managePage.module);
  await page.goto(`${Services.Moodle}/mod/${managePage.module}/${managePage.script}?id=${cmid}`, {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });
  await expect(page.getByRole('heading', { name: 'Manage Deployments' })).toBeVisible();
}

function addMinutes(datetime: string, minutes: number): string {
  const timestamp = Date.parse(`${datetime}:00Z`);
  return new Date(timestamp + minutes * 60_000).toISOString().slice(0, 16);
}

async function openScheduleModal(page: Page, participant: MoodleCrucibleParticipant) {
  await openManagePage(page, crucibleManagePage);

  const row = page.locator(`.mod-crucible-users-table tr[data-userid="${participant.userId}"]`);
  await expect(row).toContainText(participant.displayName);
  await row.locator('.user-checkbox').check();
  await page.getByRole('button', { name: /Schedule Selected/ }).click();

  const dialog = page.locator('.modal-dialog', { hasText: /Schedule Selected/ }).last();
  await expect(dialog).toBeVisible();
  return { dialog, row };
}

function backgroundColor(locator: Locator): Promise<string> {
  return locator.evaluate(element => getComputedStyle(element).backgroundColor);
}

test.describe('Moodle plugin manage deployment pages', () => {
  test('Crucible and TopoMojo use matching table headers and extend modal behavior', async ({ moodleAdminPage: page }) => {
    // TopoMojo's users table is a flexible_table, which shows "Nothing to display"
    // and no header row when the course has nobody to list, so seed one user.
    const topomojoParticipants = await seedMoodleTopomojoParticipants(
      await resolveMoodleLabActivityCmid('topomojo'),
      1
    );
    try {
      const consoleErrors: string[] = [];
      page.on('console', message => {
        if (message.type() === 'error') {
          consoleErrors.push(message.text());
        }
      });

      const headerBackgrounds = new Map<string, string>();

      for (const managePage of managePages) {
        await openManagePage(page, managePage);

        // The header colour depends on the stack's theme mode, so this compares the
        // two plugins with each other instead of pinning a literal colour. In dark
        // mode local_boost_dark paints every table cell one colour with a blanket
        // !important, header and body alike, and that flat look is accepted. In
        // light mode each plugin paints its own header (see the check below the loop).
        const header = page.locator(`${managePage.table} th`).first();
        await expect(header).toBeVisible();
        headerBackgrounds.set(managePage.name, await backgroundColor(header));

        await expect(page.locator(`${managePage.table} .cell-status`, { hasText: /^Active$/ })).toHaveCount(0);
        await expect(page.locator('#schedule-modal-content #scheduledfor-input')).toHaveAttribute(
          'value',
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/
        );

        const inProgressRow = page.locator(`${managePage.table} tbody tr[data-status="in progress"]`).first();
        if (await inProgressRow.count() === 0) {
          continue;
        }

        await inProgressRow.locator('.user-checkbox').check();
        await page.getByRole('button', { name: /Extend Selected/ }).click();

        const dialog = page.locator('.modal-dialog', { hasText: /Extend Selected/ }).last();
        const intervalInput = dialog.locator('#extend-interval-input');
        await expect(intervalInput).toBeVisible();
        await expect(intervalInput).toHaveAttribute('min', '1');
        await expect(intervalInput).toHaveAttribute('max', /\d+/);

        await intervalInput.fill('12');
        await intervalInput.press('Enter');
        await expect(intervalInput).toBeVisible();
        await expect(intervalInput).toHaveValue('12');

        await dialog.getByRole('button', { name: /Cancel/i }).click();
      }

      const darkMode = (await page.locator('html').getAttribute('data-bs-theme')) === 'dark';
      if (darkMode) {
        expect(
          new Set(headerBackgrounds.values()).size,
          `both plugins should use one table header colour, got ${JSON.stringify(Object.fromEntries(headerBackgrounds))}`
        ).toBe(1);
      } else {
        // Pending upstream: in light mode the two headers differ. mod_crucible paints
        // a literal #f5f5f5, while mod_topomojo falls back to var(--bs-tertiary-bg)
        // because --topomojo-tertiary-surface is defined only for dark mode. Asserting
        // the two actual values until one plugin adopts the other's, at which point
        // this branch should collapse into the single-colour check above.
        const tertiaryBackground = await page.evaluate(() => {
          const probe = document.createElement('div');
          probe.style.backgroundColor = 'var(--bs-tertiary-bg)';
          document.body.appendChild(probe);
          const colour = getComputedStyle(probe).backgroundColor;
          probe.remove();
          return colour;
        });
        expect(headerBackgrounds.get('Crucible')).toBe('rgb(245, 245, 245)');
        expect(headerBackgrounds.get('TopoMojo')).toBe(tertiaryBackground);
      }

      expect(consoleErrors.filter(error => error.includes('does not conform to the required format'))).toEqual([]);
    } finally {
      await cleanupMoodleTopomojoParticipants(topomojoParticipants);
    }
  });

  test.describe('Crucible schedule validation', () => {
    let participant: MoodleCrucibleParticipant | undefined;

    test.beforeEach(async () => {
      participant = await seedMoodleCrucibleParticipant(await resolveMoodleLabActivityCmid('crucible'));
    });

    test.afterEach(async () => {
      await cleanupMoodleCrucibleParticipant(participant);
      participant = undefined;
    });

    test('refreshes the schedule default and rejects a past time without submitting', async ({ moodleAdminPage: page }) => {
      await openManagePage(page, crucibleManagePage);
      const templateDatetime = await page.locator('#schedule-modal-content #scheduledfor-input').inputValue();

      const row = page.locator(`.mod-crucible-users-table tr[data-userid="${participant!.userId}"]`);
      await expect(row).toContainText(participant!.displayName);
      await row.locator('.user-checkbox').check();

      // mod_crucible/manage_deployments takes its own Date.now() baseline when the
      // AMD module initialises, which is well after domcontentloaded: the requirejs
      // bundle is still loading when the heading above becomes visible. Advancing
      // the clock before that point moves the baseline by the same amount, the
      // elapsed-time delta stays at zero and an entirely healthy plugin looks like
      // it never refreshes the default. PHP renders the button disabled and only
      // the module's change listener enables it, so waiting for it here pins the
      // baseline to real time before the clock moves.
      const scheduleButton = page.getByRole('button', { name: /Schedule Selected/ });
      await expect(scheduleButton).toBeEnabled();

      // The modal body is rendered at page load. Advance the browser wall clock
      // before opening it to prove that the displayed default is refreshed.
      await page.evaluate((advanceMs) => {
        const originalNow = Date.now.bind(Date);
        Date.now = () => originalNow() + advanceMs;
      }, 2 * 60_000);
      await scheduleButton.click();

      const dialog = page.locator('.modal-dialog', { hasText: /Schedule Selected/ }).last();
      await expect(dialog).toBeVisible();
      const datetimeInput = dialog.locator('#scheduledfor-input');
      await expect(datetimeInput).toHaveValue(addMinutes(templateDatetime, 2));

      let scheduleSubmissions = 0;
      page.on('request', request => {
        if (request.method() === 'POST'
          && request.url().includes('/mod/crucible/manage_deployments_action.php')
          && request.postData()?.includes('action=schedule_selected')) {
          scheduleSubmissions++;
        }
      });

      await datetimeInput.fill('2000-01-01T00:00');
      await dialog.getByRole('button', { name: 'Schedule', exact: true }).click();

      await expect(dialog).toBeVisible();
      await expect(dialog.locator('#schedule-past-error')).toBeVisible();
      expect(scheduleSubmissions).toBe(0);
    });

    test('submits a valid future schedule successfully', async ({ moodleAdminPage: page }) => {
      const { dialog, row } = await openScheduleModal(page, participant!);
      const datetimeInput = dialog.locator('#scheduledfor-input');
      const defaultDatetime = await datetimeInput.inputValue();

      await datetimeInput.fill(addMinutes(defaultDatetime, 24 * 60));
      await Promise.all([
        page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
        dialog.getByRole('button', { name: 'Schedule', exact: true }).click(),
      ]);

      await expect(page.getByText(/Deployment scheduled for 1 user\(s\)/i)).toBeVisible();
      await expect(row).toHaveAttribute('data-status', 'scheduled');
    });
  });
});
