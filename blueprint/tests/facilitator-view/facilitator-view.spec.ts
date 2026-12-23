// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license
// information.

// spec: specs/blueprint-test-plan.md
//
// The Facilitator View, /facilitate?msel=<id> (FacilitatorPageComponent wrapping
// app-facilitator-view), where a facilitator runs a deployed MSEL: it lists every move, group and
// event; an event with tasks opens to them and their runs. It offers Start Move/Group until a move or
// group starts (then it says Current, then Completed), Run, Cancel, Rerun, and Pause.
//
// Each test seeds its own MSEL: two moves, a field marked Facilitate and one that is not, and
// three events: the first (move 1) with two manual tasks chained on success, the second (move 1,
// a minute later) with none, and the third (move 2) with one manual task. The tasks are http GETs
// of Blueprint's health endpoint (see healthCheckTask), so they run without a Player view. The
// MSEL is marked deployed in the database (deployMselForAutomation): a real push needs Player.

import { test, expect, Services, BLUEPRINT_THEMES, applyBlueprintTheme } from '../../fixtures';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import {
  getBlueprintToken,
  createMsel,
  deleteMsel,
  createMove,
  createDataField,
  createScenarioEvent,
  setScenarioEventFieldValue,
  setAutomationTasks,
  healthCheckTask,
  latestRunStatus,
  listAutomationRuns,
  getMsel,
  getMselExecution,
  startMselMove,
  addUserMselRole,
  removeUserMselRole,
  createUnit,
  deleteUnit,
  addUnitToMsel,
  addUserToUnit,
  signInToBlueprintAs,
  navigateToMsel,
  navigateToMselSection,
  mselSectionItem,
  dashboardCard,
  tempBlueprintName,
} from '../../test-helpers';
import { randomUUID } from 'node:crypto';
import { clearMselIntegrationState, deployMselForAutomation, setMselIntegrationState } from '../../db-helpers';

const NOTE = 'Facilitator Note';
const HIDDEN = 'Hidden Field';
const FIRST_TASK = 'Check health';
const CHAINED_TASK = 'Check again';
const MOVE_TWO_TASK = 'Move two check';
const GROUP_ONE_TASK = 'Group one check';
const GROUP_ONE_CHAINED_TASK = 'Group one again';
/** How late the API lets a task due at its event time start: Automation:MissedScheduleGraceSeconds, at its default. */
const GRACE_SECONDS = 300;

interface SeededMsel {
  mselId: string;
  firstEventId: string;
  mselName: string;
  taskIds: Record<string, string>;
  withTasks: string;
  withoutTasks: string;
  moveTwo: string;
}

/**
 * The MSELs this worker's test seeded, recorded as soon as each is created so the afterEach deletes it even when a
 * later seeding step throws.
 */
const created: string[] = [];

async function seedFacilitatorMsel(
  token: string,
  opts: {
    deploy?: boolean;
    paused?: boolean;
    firstTask?: Parameters<typeof healthCheckTask>[1];
    /** Options for the task chained on the first task's success; its trigger stays. */
    chainedTask?: Parameters<typeof healthCheckTask>[1];
    /** Give move 1's group 1 (the "without tasks" event) a manual task and one chained on its success. */
    groupOneTasks?: boolean;
    /** How group 1's first task starts, with groupOneTasks: by hand, or at its event time. */
    groupOneTrigger?: 'Manual' | 'AtEventTime';
    /** When the MSEL started, which its events' times count from: now, unless this says how long ago. */
    startedSecondsAgo?: number;
    /** The time of move 1's group 1 (the "without tasks" event) after the MSEL's start: a minute, unless this says. */
    groupOneSeconds?: number;
  } = {}
): Promise<SeededMsel> {
  const mselName = tempBlueprintName('TestBP-Facilitator');
  const startTime = new Date(Date.now() - (opts.startedSecondsAgo ?? 0) * 1000).toISOString();
  const { id: mselId } = await createMsel(token, { name: mselName, status: 'Approved', startTime });
  created.push(mselId);
  await createMove(token, mselId, { moveNumber: 1, deltaSeconds: 0, description: 'Opening move' });
  await createMove(token, mselId, { moveNumber: 2, deltaSeconds: 3600, description: 'Second move' });
  // Fields first: an event gets a data value only for the fields that exist when it is created.
  await createDataField(token, mselId, {
    name: NOTE,
    dataType: 'String',
    displayOrder: 1,
    onFacilitatorView: true,
    isAssessorVisible: true,
    onExerciseView: true,
  });
  await createDataField(token, mselId, { name: HIDDEN, dataType: 'String', displayOrder: 2 });

  const suffix = `${Date.now()}`;
  const notes = {
    withTasks: `with-tasks-${suffix}`,
    withoutTasks: `without-tasks-${suffix}`,
    moveTwo: `move-two-${suffix}`,
  };
  const first = await createScenarioEvent(token, mselId, { deltaSeconds: 0 });
  await setScenarioEventFieldValue(token, first.id, NOTE, notes.withTasks);
  await setScenarioEventFieldValue(token, first.id, HIDDEN, `hidden-${suffix}`);
  const second = await createScenarioEvent(token, mselId, { deltaSeconds: opts.groupOneSeconds ?? 60 });
  await setScenarioEventFieldValue(token, second.id, NOTE, notes.withoutTasks);
  const third = await createScenarioEvent(token, mselId, { deltaSeconds: 3600 });
  await setScenarioEventFieldValue(token, third.id, NOTE, notes.moveTwo);

  const taskIds: Record<string, string> = {};
  for (const t of await setAutomationTasks(token, first.id, [
    healthCheckTask(FIRST_TASK, opts.firstTask),
    healthCheckTask(CHAINED_TASK, { ...opts.chainedTask, triggerCondition: 'OnSuccess', triggerTask: FIRST_TASK }),
  ])) {
    taskIds[t.name] = t.id;
  }
  for (const t of await setAutomationTasks(token, third.id, [healthCheckTask(MOVE_TWO_TASK)])) {
    taskIds[t.name] = t.id;
  }
  if (opts.groupOneTasks) {
    for (const t of await setAutomationTasks(token, second.id, [
      healthCheckTask(GROUP_ONE_TASK, { triggerCondition: opts.groupOneTrigger ?? 'Manual' }),
      healthCheckTask(GROUP_ONE_CHAINED_TASK, { triggerCondition: 'OnSuccess', triggerTask: GROUP_ONE_TASK }),
    ])) {
      taskIds[t.name] = t.id;
    }
  }
  if (opts.deploy ?? true) await deployMselForAutomation(mselId, { paused: opts.paused });
  return { mselId, mselName, firstEventId: first.id, taskIds, ...notes };
}

async function gotoFacilitatorPage(page: Page, mselId: string): Promise<void> {
  await page.goto(`${Services.Blueprint.UI}/facilitate?msel=${mselId}`, { waitUntil: 'domcontentloaded' });
}

/**
 * Watches the page's hub connections for the API's answer to the page's own join of the MSEL, after which the page is
 * in the MSEL's SignalR group: selectMsel for the MSEL editor and the Assessor page, JoinExerciseView for the Exercise
 * View page. Each joins a moment after it opens, and a change made before then never reaches it. Call before
 * navigating; the returned function waits for the answer.
 */
function watchHubJoin(page: Page, target: 'selectMsel' | 'JoinExerciseView', mselId: string): () => Promise<void> {
  let answered = false;
  const messages = (payload: string | Buffer) =>
    String(payload)
      .split('\x1e')
      .filter(Boolean)
      .map((m) => {
        try {
          return JSON.parse(m);
        } catch {
          return null;
        }
      });
  page.on('websocket', (ws) => {
    if (!ws.url().includes('/hubs/main')) return;
    // invocation ids count from 0 on each connection
    const asked = new Set<string>();
    ws.on('framesent', (frame) => {
      for (const m of messages(frame.payload)) {
        if (m?.type === 1 && m.target === target && JSON.stringify(m.arguments).includes(mselId)) asked.add(m.invocationId);
      }
    });
    ws.on('framereceived', (frame) => {
      for (const m of messages(frame.payload)) {
        if (m?.type === 3 && asked.has(m.invocationId) && !m.error) answered = true;
      }
    });
  });
  return () =>
    expect.poll(() => answered, { message: `the hub never answered the page's ${target} of MSEL ${mselId}`, timeout: 15000 }).toBe(true);
}

/** An event row, found by its unique Facilitator Note value. */
function eventRow(page: Page, note: string): Locator {
  return page.locator('app-facilitator-view tr.event-row').filter({ hasText: note });
}

/** A move's or group's row, found by its label ("Move 1", "Group 0"); the nth of that label, for a group. */
function sectionRow(page: Page, kind: 'move' | 'group', label: string, nth = 0): Locator {
  return page
    .locator(`app-facilitator-view tr.${kind}-header-row`)
    .filter({ has: page.getByText(label, { exact: true }) })
    .nth(nth);
}

/** Wait for event rows: every move, group and event has a row, which shows once the MSEL's data loads. */
async function showEvents(page: Page, ...notes: string[]): Promise<void> {
  for (const note of notes) await expect(eventRow(page, note)).toBeVisible({ timeout: 30000 });
}

/** Open an event's automation panel, by a click on its row, and return it. */
async function openAutomationPanel(page: Page, note: string): Promise<Locator> {
  await showEvents(page, note);
  const row = eventRow(page, note);
  // the row only opens once its tasks have loaded, when it gains aria-expanded; a click before that does nothing
  await expect(row).toHaveAttribute('aria-expanded', /^(true|false)$/);
  if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click();
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  const panel = row.locator('xpath=following-sibling::tr[1]').locator('app-facilitator-automation-panel');
  await expect(panel).toBeVisible();
  return panel;
}

for (const theme of BLUEPRINT_THEMES) {
  test.describe(`${theme} theme › Facilitator View`, () => {
    let token: string;
    let seeded: SeededMsel | undefined;

    test.beforeEach(async () => {
      token = await getBlueprintToken();
    });

    test.afterEach(async () => {
      seeded = undefined;
      for (const mselId of created.splice(0)) {
        try {
          // Back to an ordinary MSEL first, so deleting it does not queue a pull.
          await clearMselIntegrationState(mselId);
        } finally {
          await deleteMsel(token, mselId);
        }
      }
    });

    test('Lists every move, the events with tasks, and the Facilitate columns', async ({
      blueprintAuthenticatedPage: page,
    }) => {
      await applyBlueprintTheme(page, theme);
      seeded = await seedFacilitatorMsel(token);
      await gotoFacilitatorPage(page, seeded.mselId);

      const view = page.locator('app-facilitator-view');
      // expect: both moves have a header with their Start button, and the summary says it has not started
      await expect(view.getByText('Not started')).toBeVisible({ timeout: 30000 });
      await expect(view.getByRole('button', { name: 'Start Move 1' })).toBeVisible();
      await expect(view.getByRole('button', { name: 'Start Move 2' })).toBeVisible();

      // expect: every move, group and event has a row, the event without tasks too; group 0 of each move and move 1's
      // group 1, for the event a minute later
      await showEvents(page, seeded.withTasks, seeded.withoutTasks, seeded.moveTwo);
      await expect(view.locator('tr.group-header-row')).toHaveText([/Group 0/, /Group 1/, /Group 0/]);
      await expect(eventRow(page, seeded.withTasks)).toContainText('2 not run');

      // expect: an event with tasks starts closed, and one without has nothing to open
      await expect(eventRow(page, seeded.withTasks)).toHaveAttribute('aria-expanded', 'false');
      await expect(eventRow(page, seeded.withoutTasks)).not.toHaveAttribute('aria-expanded');
      await expect(view.locator('tr.detail-row')).toHaveCount(0);

      // expect: the columns are the system ones, Automation, and the field marked Facilitate only
      const headers = view.locator('thead th');
      await expect(headers.first()).toHaveText('#');
      await expect(headers.filter({ hasText: 'Execution Time' })).toHaveCount(1);
      await expect(headers.filter({ hasText: 'Automation' })).toHaveCount(1);
      await expect(headers.filter({ hasText: NOTE })).toHaveCount(1);
      await expect(headers.filter({ hasText: HIDDEN })).toHaveCount(0);

      // expect: "Only events with tasks" is in the search row, which opens from the filter button, and starts off
      const toggle = view.getByRole('switch', { name: 'Only events with tasks' });
      await expect(toggle).toHaveCount(0);
      await view.getByRole('button', { name: 'Search Events' }).click();
      await expect(toggle).not.toBeChecked();

      // expect: turning it on hides the event without tasks, but not its group's row
      await toggle.click();
      await expect(eventRow(page, seeded.withoutTasks)).toHaveCount(0);
      await expect(sectionRow(page, 'group', 'Group 1')).toBeVisible();
      await expect(eventRow(page, seeded.withTasks)).toBeVisible();

      // expect: closing the search row turns it off, so every event shows again
      await view.locator('.summary-buttons').getByRole('button', { name: 'Clear Search' }).click();
      await expect(toggle).toHaveCount(0);
      await expect(eventRow(page, seeded.withoutTasks)).toBeVisible();

      // expect: no group offers Start Group. A group 0 never does (Start Move starts it), and the group of the event
      // without tasks has nothing to do, since the MSEL uses neither CITE nor Gallery.
      await expect(view.getByRole('button', { name: /^Start Group/ })).toHaveCount(0);
    });

    test('Expand All, Collapse All and a click open and close the events with tasks', async ({
      blueprintAuthenticatedPage: page,
    }) => {
      await applyBlueprintTheme(page, theme);
      seeded = await seedFacilitatorMsel(token);
      await gotoFacilitatorPage(page, seeded.mselId);
      const view = page.locator('app-facilitator-view');
      const details = view.locator('tr.detail-row');
      const expandAll = view.getByRole('button', { name: 'Expand All' });
      const collapseAll = view.getByRole('button', { name: 'Collapse All' });
      await showEvents(page, seeded.withTasks, seeded.withoutTasks, seeded.moveTwo);
      await expect(collapseAll).toBeDisabled();

      // expect: Expand All opens the two events with tasks; the one without has nothing to open
      await expandAll.click();
      await expect(details).toHaveCount(2);
      await expect(details.first()).toContainText(FIRST_TASK);
      await expect(details.last()).toContainText(MOVE_TWO_TASK);
      await expect(expandAll).toBeDisabled();

      await collapseAll.click();
      await expect(details).toHaveCount(0);

      // expect: a click on an event's row opens it, Enter closes it again, and a click on one without tasks does nothing
      await eventRow(page, seeded.withTasks).click();
      await expect(details).toHaveCount(1);
      await page.keyboard.press('Enter');
      await expect(details).toHaveCount(0);
      await eventRow(page, seeded.withoutTasks).click();
      await expect(details).toHaveCount(0);
    });

    test('A facilitator runs a task, its chain follows, and a task that ran once is not rerun', async ({
      blueprintAuthenticatedPage: page,
    }) => {
      await applyBlueprintTheme(page, theme);
      seeded = await seedFacilitatorMsel(token);
      const { mselId, taskIds } = seeded;
      await gotoFacilitatorPage(page, mselId);

      const panel = await openAutomationPanel(page, seeded.withTasks);
      await expect(panel.getByRole('button', { name: `Run ${FIRST_TASK}` })).toBeEnabled();

      await panel.getByRole('button', { name: `Run ${FIRST_TASK}` }).click();

      // expect: the task and the one chained after it succeed, on the server and on the page
      await expect.poll(() => latestRunStatus(token, mselId, taskIds[FIRST_TASK]), { timeout: 30000 }).toBe('Succeeded');
      await expect.poll(() => latestRunStatus(token, mselId, taskIds[CHAINED_TASK]), { timeout: 30000 }).toBe('Succeeded');
      await expect(eventRow(page, seeded.withTasks)).toContainText('2 succeeded', { timeout: 15000 });

      // expect: a task that is not repeatable and succeeded is not rerun
      const rerun = panel.getByRole('button', { name: `Rerun ${FIRST_TASK}` });
      await expect(rerun).toBeDisabled();

      // expect: the task's run shows in the panel, with its status, how it started, and its output
      const runRow = panel
        .locator('tbody tr')
        .filter({ has: page.getByRole('cell', { name: `1. ${FIRST_TASK}`, exact: true }) });
      await expect(runRow).toContainText('Succeeded');
      await expect(runRow).toContainText('Run by hand');
      await expect(runRow).toContainText('Healthy');
    });

    test('A waiting task can be cancelled, and then run again', async ({ blueprintAuthenticatedPage: page }) => {
      await applyBlueprintTheme(page, theme);
      // A long delay holds the run as waiting until it is cancelled.
      seeded = await seedFacilitatorMsel(token, { firstTask: { delaySeconds: 600, repeatable: true } });
      const { mselId, taskIds } = seeded;
      await gotoFacilitatorPage(page, mselId);

      const panel = await openAutomationPanel(page, seeded.withTasks);
      await panel.getByRole('button', { name: `Run ${FIRST_TASK}` }).click();
      // expect: the summary and the event's row both count it as waiting
      await expect(page.locator('.facilitator-summary').getByText('1 waiting')).toBeVisible({ timeout: 15000 });
      await expect(eventRow(page, seeded.withTasks)).toContainText('1 waiting');

      await panel.getByRole('button', { name: `Cancel ${FIRST_TASK}` }).click();

      // expect: the run is cancelled, so nothing it would trigger runs
      await expect.poll(() => latestRunStatus(token, mselId, taskIds[FIRST_TASK]), { timeout: 30000 }).toBe('Cancelled');
      expect(await latestRunStatus(token, mselId, taskIds[CHAINED_TASK])).toBeNull();

      // expect: a repeatable task can be run again once its run ended
      const rerun = panel.getByRole('button', { name: `Rerun ${FIRST_TASK}` });
      await expect(rerun).toBeEnabled({ timeout: 15000 });
      await rerun.click();
      await expect
        .poll(async () => (await listAutomationRuns(token, mselId, 'Exercise')).filter((r) => r.automationTaskId === taskIds[FIRST_TASK]).length)
        .toBe(2);

      // expect: the panel lists both runs, the waiting rerun first, and only it can be cancelled
      const firstTaskRows = panel.locator('tbody tr').filter({ hasNotText: CHAINED_TASK }).filter({ hasNotText: 'Not run' });
      await expect(firstTaskRows).toHaveCount(2, { timeout: 15000 });
      await expect(firstTaskRows.first()).toContainText('Waiting');
      await expect(firstTaskRows.last()).toContainText('Cancelled');
      await expect(panel.getByRole('button', { name: /^Cancel / })).toHaveCount(1);
      await expect(firstTaskRows.first().getByRole('button', { name: `Cancel ${FIRST_TASK}` })).toBeVisible();
    });

    test('Starting a move makes it current and runs the manual tasks chosen', async ({
      blueprintAuthenticatedPage: page,
    }) => {
      await applyBlueprintTheme(page, theme);
      seeded = await seedFacilitatorMsel(token);
      const { mselId, taskIds } = seeded;
      await gotoFacilitatorPage(page, mselId);

      await page.getByRole('button', { name: 'Start Move 2' }).click();

      // expect: the dialog says what starting the move does, and offers the move's manual task
      const dialog = page.getByRole('dialog', { name: 'Start Move 2' });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText("Make this move, at its group 0, the MSEL's current one");
      const task = dialog.getByRole('checkbox', { name: new RegExp(`${MOVE_TWO_TASK}$`) });
      await expect(task).toBeChecked();
      await dialog.getByRole('button', { name: 'Start Move' }).click();
      await expect(dialog).toBeHidden();

      // expect: move 2 is current on the page and the server, and its task ran
      await expect(page.locator('app-facilitator-view').getByText('Now: Move 2 · Group 0 · started ')).toBeVisible({
        timeout: 15000,
      });
      // expect: a move starts once: move 2 says it is current, since when, and move 1 that it is completed
      await expect(sectionRow(page, 'move', 'Move 2')).toContainText(/Current · started /);
      await expect(sectionRow(page, 'move', 'Move 1')).toContainText('Completed');
      await expect(page.getByRole('button', { name: /^Start Move/ })).toHaveCount(0);
      await expect.poll(async () => Number((await getMselExecution(token, mselId)).currentMoveNumber)).toBe(2);
      await expect.poll(() => latestRunStatus(token, mselId, taskIds[MOVE_TWO_TASK]), { timeout: 30000 }).toBe('Succeeded');
      // expect: the move 1 tasks were not run
      expect(await latestRunStatus(token, mselId, taskIds[FIRST_TASK])).toBeNull();

      // expect: the Assessor View's toolbar says where the exercise is, without the task counts
      await page.goto(`${Services.Blueprint.UI}/assess?msel=${mselId}`, { waitUntil: 'domcontentloaded' });
      const assessorToolbar = page.locator('app-assessor-view .assessor-toolbar');
      await expect(assessorToolbar.getByText('Now: Move 2 · Group 0 · started ')).toBeVisible({ timeout: 30000 });
      await expect(assessorToolbar).not.toContainText('failed');

      // expect: so does the Exercise View's top row, and its move rows say which move is completed and which current
      await navigateToMselSection(page, mselId, 'Exercise View');
      const exercise = page.locator('app-msel-view');
      await expect(exercise.locator('.exercise-toolbar').getByText('Now: Move 2 · Group 0 · started ')).toBeVisible({
        timeout: 30000,
      });
      await expect(exercise.locator('tr.move-start-row').filter({ hasText: 'Start Move 1' })).toContainText('Completed');
      await expect(exercise.locator('tr.move-start-row').filter({ hasText: 'Start Move 2' })).toContainText(
        /Current · started /
      );
    });

    test('Starting a group makes it current and runs its manual tasks, and their chain', async ({
      blueprintAuthenticatedPage: page,
    }) => {
      await applyBlueprintTheme(page, theme);
      seeded = await seedFacilitatorMsel(token, { groupOneTasks: true });
      const { mselId, taskIds } = seeded;
      await gotoFacilitatorPage(page, mselId);
      // the "without tasks" event is move 1's group 1, which has tasks in this test
      await showEvents(page, seeded.withTasks, seeded.withoutTasks);

      // expect: Start Move 1 starts its group 0, so it offers group 0's manual task and not group 1's
      await page.getByRole('button', { name: 'Start Move 1' }).click();
      const moveDialog = page.getByRole('dialog', { name: 'Start Move 1' });
      await expect(moveDialog).toBeVisible();
      await expect(moveDialog.getByRole('checkbox', { name: new RegExp(`${FIRST_TASK}$`) })).toBeChecked();
      await expect(moveDialog.getByRole('checkbox', { name: new RegExp(`${GROUP_ONE_TASK}$`) })).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(moveDialog).toBeHidden();

      // expect: no group offers Start Group until its move has started
      await expect(page.getByRole('button', { name: /^Start Group/ })).toHaveCount(0);

      // start move 1 without its task, which this test checks never runs
      await page.getByRole('button', { name: 'Start Move 1' }).click();
      await expect(moveDialog).toBeVisible();
      await moveDialog.getByRole('checkbox', { name: new RegExp(`${FIRST_TASK}$`) }).uncheck();
      await moveDialog.getByRole('button', { name: 'Start Move' }).click();
      await expect(moveDialog).toBeHidden();
      await expect(page.locator('.facilitator-summary').getByText('Now: Move 1 · Group 0 · started ')).toBeVisible({
        timeout: 15000,
      });

      // expect: group 0 has no Start Group of its own; group 1, in the current move, does
      await expect(page.getByRole('button', { name: 'Start Group 0' })).toHaveCount(0);
      await page.getByRole('button', { name: 'Start Group 1' }).click();

      // expect: the dialog offers the group's manual task, not the one it triggers
      const dialog = page.getByRole('dialog', { name: 'Start Move 1 · Group 1' });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('checkbox', { name: new RegExp(`${GROUP_ONE_TASK}$`) })).toBeChecked();
      await expect(dialog.getByRole('checkbox', { name: new RegExp(`${GROUP_ONE_CHAINED_TASK}$`) })).toHaveCount(0);
      await dialog.getByRole('button', { name: 'Start Group' }).click();
      await expect(dialog).toBeHidden();

      // expect: move 1 group 1 is current, and the task and the one chained after it ran; group 0's and move 2's did not
      await expect(page.locator('.facilitator-summary').getByText('Now: Move 1 · Group 1 · started ')).toBeVisible({
        timeout: 15000,
      });
      // expect: group 1 says it is current, and group 0 before it completed; Start Group 1 is gone
      await expect(sectionRow(page, 'group', 'Group 1')).toContainText(/Current · started /);
      await expect(sectionRow(page, 'group', 'Group 0')).toContainText('Completed');
      await expect(page.getByRole('button', { name: 'Start Group 1' })).toHaveCount(0);
      await expect.poll(() => latestRunStatus(token, mselId, taskIds[GROUP_ONE_TASK]), { timeout: 30000 }).toBe('Succeeded');
      await expect
        .poll(() => latestRunStatus(token, mselId, taskIds[GROUP_ONE_CHAINED_TASK]), { timeout: 30000 })
        .toBe('Succeeded');
      expect(await latestRunStatus(token, mselId, taskIds[FIRST_TASK])).toBeNull();
      expect(await latestRunStatus(token, mselId, taskIds[MOVE_TWO_TASK])).toBeNull();
    });

    test('A start Gallery refuses says Failed start, and Retry starts it again', async ({
      blueprintAuthenticatedPage: page,
    }) => {
      await applyBlueprintTheme(page, theme);
      seeded = await seedFacilitatorMsel(token);
      const { mselId, taskIds } = seeded;
      // Gallery has no such exhibit, so it refuses to move it
      await setMselIntegrationState(mselId, { useGallery: true, galleryExhibitId: randomUUID() });
      await gotoFacilitatorPage(page, mselId);

      await page.getByRole('button', { name: 'Start Move 1' }).click();
      const dialog = page.getByRole('dialog', { name: 'Start Move 1' });
      await expect(dialog).toContainText('Set the Gallery exhibit to move 1, inject 0');
      await dialog.getByRole('button', { name: 'Start Move' }).click();

      // expect: the dialog stays open to say the move started but Gallery refused, and why
      await expect(dialog).toContainText('Started, but not everything could be changed', { timeout: 30000 });
      await expect(dialog).toContainText('The Gallery exhibit could not be moved');
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(dialog).toBeHidden();

      // expect: the move is current, and its row says Failed start, with Retry, where Current would be; its group 0
      // says Failed start too, without a Retry of its own
      const moveOne = sectionRow(page, 'move', 'Move 1');
      await expect(moveOne).toContainText('Failed start', { timeout: 15000 });
      await expect(moveOne).not.toContainText('Current');
      const retry = moveOne.getByRole('button', { name: 'Retry Start Move 1' });
      await expect(retry).toBeEnabled();
      const groupZero = sectionRow(page, 'group', 'Group 0');
      await expect(groupZero).toContainText('Failed start');
      await expect(groupZero.getByRole('button', { name: /^Retry/ })).toHaveCount(0);
      await expect(page.locator('.facilitator-summary').getByText('Now: Move 1 · Group 0 · started ')).toBeVisible();
      await expect.poll(() => latestRunStatus(token, mselId, taskIds[FIRST_TASK]), { timeout: 30000 }).toBe('Succeeded');

      // Gallery is taken off the MSEL, so the retry has nothing to refuse
      await setMselIntegrationState(mselId, { useGallery: false, galleryExhibitId: null });
      const startedAt = (await getMselExecution(token, mselId)).currentGroupStartedAt;
      await retry.click();

      // expect: the row says Current, the move kept the time it first started, and no task ran again
      await expect(moveOne).toContainText(/Current · started /, { timeout: 15000 });
      await expect(moveOne.getByRole('button', { name: /^Retry/ })).toHaveCount(0);
      await expect(groupZero).not.toContainText('Failed start');
      expect((await getMselExecution(token, mselId)).currentGroupStartedAt).toBe(startedAt);
      const runs = await listAutomationRuns(token, mselId, 'Exercise');
      const starts = runs.filter((r) => r.source === 'GroupStart' && !r.automationTaskId);
      expect(starts.map((r) => r.status).sort()).toEqual(['Failed', 'Succeeded']);
      expect(runs.filter((r) => r.automationTaskId === taskIds[FIRST_TASK])).toHaveLength(1);
    });

    test('A MSEL whose groups run on their own moves on to each group as its tasks start', async ({
      blueprintAuthenticatedPage: page,
    }) => {
      await applyBlueprintTheme(page, theme);
      // Move 1's group 0 and group 1 each have a task that runs at its event time, and no manual task, so no one starts
      // them. The MSEL started 45 s ago, so group 0's time has come and group 1's, a minute in, comes 15 s from now.
      seeded = await seedFacilitatorMsel(token, {
        paused: true,
        firstTask: { triggerCondition: 'AtEventTime' },
        groupOneTasks: true,
        groupOneTrigger: 'AtEventTime',
        startedSecondsAgo: 45,
      });
      const { mselId, taskIds } = seeded;
      await gotoFacilitatorPage(page, mselId);
      const view = page.locator('app-facilitator-view');
      await expect(view.getByText('Automation is paused')).toBeVisible({ timeout: 30000 });
      await showEvents(page, seeded.withTasks, seeded.withoutTasks, seeded.moveTwo);

      // expect: move 1 offers its Start, as a first move that isn't move 0 always does; so does move 2, with a manual task
      await expect(view.getByRole('button', { name: 'Start Move 2' })).toBeVisible();
      await expect(view.getByRole('button', { name: 'Start Move 1' })).toBeVisible();

      await view.getByRole('button', { name: 'Resume Automation' }).click();

      // expect: when group 1's task runs at its time, the MSEL is at group 1, without a start, on the server and in the
      // summary; group 0 is completed and group 1 is current
      await expect.poll(() => latestRunStatus(token, mselId, taskIds[GROUP_ONE_TASK]), { timeout: 30000 }).toBe('Succeeded');
      await expect
        .poll(async () => {
          const execution = await getMselExecution(token, mselId);
          return [Number(execution.currentMoveNumber), Number(execution.currentGroupNumber)];
        })
        .toEqual([1, 1]);
      await expect(view.getByText(/Now: Move 1 · Group 1/)).toBeVisible({ timeout: 15000 });
      await expect(view.getByRole('button', { name: 'Start Move 1' })).toHaveCount(0);
      await expect(sectionRow(page, 'group', 'Group 0')).toContainText('Completed');
      await expect(sectionRow(page, 'group', 'Group 1')).toContainText(/Current/);
      expect(await latestRunStatus(token, mselId, taskIds[FIRST_TASK])).toBe('Succeeded');
      // expect: the MSEL was not moved on to move 2, whose manual task waits for its start
      await expect(view.getByRole('button', { name: 'Start Move 2' })).toBeVisible();
    });

    test('The Exercise View and Assessor View on their own pages follow the exercise live', async ({
      blueprintAuthenticatedPage: page,
    }) => {
      await applyBlueprintTheme(page, theme);
      seeded = await seedFacilitatorMsel(token);
      const { mselId, firstEventId } = seeded;

      // expect: the Exercise View at its own URL shows a start and an edit made elsewhere, without a reload, once it
      // has joined the MSEL's Exercise View group
      const exerciseJoined = watchHubJoin(page, 'JoinExerciseView', mselId);
      await page.goto(`${Services.Blueprint.UI}/msel/${mselId}/view`, { waitUntil: 'domcontentloaded' });
      const exercise = page.locator('app-msel-view');
      await expect(exercise.getByText(seeded.withTasks)).toBeVisible({ timeout: 30000 });
      await exerciseJoined();
      await expect(exercise.locator('.exercise-toolbar')).not.toContainText('Now: Move');
      await startMselMove(token, mselId, 1);
      await expect(exercise.locator('.exercise-toolbar').getByText('Now: Move 1 · Group 0 · started ')).toBeVisible({
        timeout: 15000,
      });
      const edited = `edited-${Date.now()}`;
      await setScenarioEventFieldValue(token, firstEventId, NOTE, edited);
      await expect(exercise.getByText(edited)).toBeVisible({ timeout: 15000 });
      await expect(exercise.getByText(seeded.withTasks)).toHaveCount(0);

      // expect: so does the Assessor View at its own URL, once it has selected the MSEL on the hub
      const assessorJoined = watchHubJoin(page, 'selectMsel', mselId);
      await page.goto(`${Services.Blueprint.UI}/assess?msel=${mselId}`, { waitUntil: 'domcontentloaded' });
      const assessor = page.locator('app-assessor-view');
      const toolbar = assessor.locator('.assessor-toolbar');
      await expect(toolbar.getByText('Now: Move 1 · Group 0 · started ')).toBeVisible({ timeout: 30000 });
      await expect(assessor.getByText(edited)).toBeVisible();
      await assessorJoined();
      await startMselMove(token, mselId, 2);
      await expect(toolbar.getByText('Now: Move 2 · Group 0 · started ')).toBeVisible({ timeout: 15000 });
      const again = `again-${Date.now()}`;
      await setScenarioEventFieldValue(token, firstEventId, NOTE, again);
      await expect(assessor.getByText(again)).toBeVisible({ timeout: 15000 });
    });

    test('A pause holds a task due at its event time, and resuming runs it', async ({
      blueprintAuthenticatedPage: page,
    }) => {
      await applyBlueprintTheme(page, theme);
      // The first task is due at once: its event is at the MSEL's start, which is now.
      seeded = await seedFacilitatorMsel(token, { paused: true, firstTask: { triggerCondition: 'AtEventTime' } });
      const { mselId, taskIds } = seeded;
      await gotoFacilitatorPage(page, mselId);
      const view = page.locator('app-facilitator-view');
      await expect(view.getByText('Automation is paused')).toBeVisible({ timeout: 30000 });

      // A task run by hand goes ahead while paused, which also shows the scheduler has had its turn.
      const moveTwo = await openAutomationPanel(page, seeded.moveTwo);
      await moveTwo.getByRole('button', { name: `Run ${MOVE_TWO_TASK}` }).click();
      await expect.poll(() => latestRunStatus(token, mselId, taskIds[MOVE_TWO_TASK]), { timeout: 30000 }).toBe('Succeeded');

      // expect: the task due at its event time has not run while paused
      expect(await latestRunStatus(token, mselId, taskIds[FIRST_TASK])).toBeNull();

      // expect: resuming runs it, as scheduled, and the task chained after it follows
      await view.getByRole('button', { name: 'Resume Automation' }).click();
      await expect.poll(() => latestRunStatus(token, mselId, taskIds[FIRST_TASK]), { timeout: 30000 }).toBe('Succeeded');
      const scheduled = (await listAutomationRuns(token, mselId, 'Exercise')).find((r) => r.automationTaskId === taskIds[FIRST_TASK]);
      expect(scheduled.source).toBe('Schedule');
      await expect.poll(() => latestRunStatus(token, mselId, taskIds[CHAINED_TASK]), { timeout: 30000 }).toBe('Succeeded');
    });

    test('Resume warns of a task too far past its time, which can be run by hand first', async ({
      blueprintAuthenticatedPage: page,
    }) => {
      await applyBlueprintTheme(page, theme);
      // The first task was due at the MSEL's start, 10 s longer ago than the API lets a task due at its event time start
      // late (Automation:MissedScheduleGraceSeconds), so resuming would record it as skipped. Group 1's task, 3 minutes
      // in, is due 130 s ago, in time by almost 3 minutes: it runs when the automation resumes.
      seeded = await seedFacilitatorMsel(token, {
        paused: true,
        firstTask: { triggerCondition: 'AtEventTime' },
        groupOneTasks: true,
        groupOneTrigger: 'AtEventTime',
        startedSecondsAgo: GRACE_SECONDS + 10,
        groupOneSeconds: 180,
      });
      const { mselId, taskIds } = seeded;
      const grace = Number((await getMselExecution(token, mselId)).missedScheduleGraceSeconds);
      expect(grace, 'the API is not at its default grace').toBe(GRACE_SECONDS);
      await gotoFacilitatorPage(page, mselId);
      const view = page.locator('app-facilitator-view');
      await expect(view.getByText('Automation is paused')).toBeVisible({ timeout: 30000 });
      await showEvents(page, seeded.withTasks);

      // 1. Resume: the warning names the task, and not group 1's; Cancel keeps the automation paused
      await view.getByRole('button', { name: 'Resume Automation' }).click();
      const warning = page.getByRole('dialog').filter({ hasText: 'Resume Automation' });
      await expect(warning).toBeVisible();
      await expect(warning.getByRole('alert')).toContainText(/passed more than .+ ago, so resuming the automation records it as skipped/);
      await expect(warning.getByRole('listitem')).toHaveText([new RegExp(`^Event \\d+ › 1\\. ${FIRST_TASK}, due at `)]);
      await warning.getByRole('button', { name: 'Cancel' }).click();
      await expect(warning).toBeHidden();
      await expect(view.getByText('Automation is paused')).toBeVisible();
      expect((await getMselExecution(token, mselId)).automationPaused).toBe(true);

      // 2. Run it by hand while paused, then resume: there is nothing left to warn of
      const panel = await openAutomationPanel(page, seeded.withTasks);
      await panel.getByRole('button', { name: `Run ${FIRST_TASK}` }).click();
      await expect.poll(() => latestRunStatus(token, mselId, taskIds[FIRST_TASK]), { timeout: 30000 }).toBe('Succeeded');
      await view.getByRole('button', { name: 'Resume Automation' }).click();
      await expect(view.getByText('Automation is paused')).toHaveCount(0);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect.poll(async () => (await getMselExecution(token, mselId)).automationPaused).toBe(false);

      // expect: once the scheduler has run group 1's task, it has looked at the first task too, and took the run by
      // hand as its run at its time: it is not run again, nor recorded as skipped, so the event still says how it went
      await expect.poll(() => latestRunStatus(token, mselId, taskIds[GROUP_ONE_TASK]), { timeout: 30000 }).toBe('Succeeded');
      const runs = (await listAutomationRuns(token, mselId, 'Exercise')).filter((r) => r.automationTaskId === taskIds[FIRST_TASK]);
      expect(runs.map((r) => r.source)).toEqual(['Manual']);
      await expect(eventRow(page, seeded.withTasks)).toContainText('2 succeeded', { timeout: 15000 });
    });

    test('A task that fails starts the task chained on its failure, not on its success', async ({
      blueprintAuthenticatedPage: page,
    }) => {
      await applyBlueprintTheme(page, theme);
      seeded = await seedFacilitatorMsel(token);
      const { mselId } = seeded;
      // The endpoint never answers this text, so the task fails.
      const tasks = await setAutomationTasks(token, seeded.firstEventId, [
        healthCheckTask('Fails', { expectedOutput: 'not-what-it-says' }),
        healthCheckTask('On its failure', { triggerCondition: 'OnFailure', triggerTask: 'Fails' }),
        healthCheckTask('On its success', { triggerCondition: 'OnSuccess', triggerTask: 'Fails' }),
        healthCheckTask('On its completion', { triggerCondition: 'OnCompletion', triggerTask: 'Fails' }),
      ]);
      const id = (name: string) => tasks.find((t) => t.name === name).id;
      await gotoFacilitatorPage(page, mselId);

      const panel = await openAutomationPanel(page, seeded.withTasks);
      await panel.getByRole('button', { name: 'Run Fails' }).click();

      await expect.poll(() => latestRunStatus(token, mselId, id('Fails')), { timeout: 30000 }).toBe('Failed');
      await expect.poll(() => latestRunStatus(token, mselId, id('On its failure')), { timeout: 30000 }).toBe('Succeeded');
      await expect.poll(() => latestRunStatus(token, mselId, id('On its completion')), { timeout: 30000 }).toBe('Succeeded');
      expect(await latestRunStatus(token, mselId, id('On its success'))).toBeNull();
      // expect: the event's row counts the failure
      await expect(eventRow(page, seeded.withTasks)).toContainText('1 of 4 failed', { timeout: 15000 });
    });

    test('Pausing the automation is saved and can be undone', async ({ blueprintAuthenticatedPage: page }) => {
      await applyBlueprintTheme(page, theme);
      seeded = await seedFacilitatorMsel(token);
      const { mselId } = seeded;
      await gotoFacilitatorPage(page, mselId);

      await page.getByRole('button', { name: 'Pause Automation' }).click();

      // expect: the view says so, the server has it, and it lasts across a reload
      const view = page.locator('app-facilitator-view');
      await expect(view.getByText('Automation is paused')).toBeVisible();
      await expect.poll(async () => (await getMselExecution(token, mselId)).automationPaused).toBe(true);
      await page.reload();
      await expect(view.getByText('Automation is paused')).toBeVisible({ timeout: 30000 });

      await view.getByRole('button', { name: 'Resume Automation' }).click();
      await expect(view.getByText('Automation is paused')).toHaveCount(0);
      await expect.poll(async () => (await getMselExecution(token, mselId)).automationPaused).toBe(false);
    });

    test('The Data Fields Facilitate column chooses the columns of the editor tab', async ({
      blueprintAuthenticatedPage: page,
    }) => {
      await applyBlueprintTheme(page, theme);
      seeded = await seedFacilitatorMsel(token);
      await navigateToMselSection(page, seeded.mselId, 'Data Fields');
      // The tab shows the List and View flags at first; add the Facilitate column.
      await page.getByRole('combobox', { name: 'Display columns' }).click();
      await page.getByRole('option', { name: 'Facilitate', exact: true }).click();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('listbox')).toHaveCount(0);

      // Mark the hidden field Facilitate, and take the Move column off.
      const facilitate = (name: string) =>
        page
          .locator('mat-row')
          .filter({ has: page.getByText(name, { exact: true }) })
          .locator('mat-checkbox[title="Display on the Facilitator View"]')
          .getByRole('checkbox');
      for (const [name, checked] of [
        [HIDDEN, true],
        ['Move', false],
      ] as const) {
        const box = facilitate(name);
        await expect(box).toBeChecked({ checked: !checked, timeout: 15000 });
        const saved = page.waitForResponse(
          (r) => r.request().method() === 'PUT' && /\/api\/(datafields|msels)\//i.test(new URL(r.url()).pathname)
        );
        await box.click();
        expect((await saved).ok()).toBe(true);
      }

      await mselSectionItem(page, 'Facilitator View').click();
      const headers = page.locator('app-facilitator-view thead th');
      await expect(headers.filter({ hasText: HIDDEN })).toHaveCount(1, { timeout: 15000 });
      await expect(headers.filter({ hasText: NOTE })).toHaveCount(1);
      await expect(headers.filter({ hasText: /^Move$/ })).toHaveCount(0);
      await expect(headers.filter({ hasText: /^Group$/ })).toHaveCount(1);
    });

    test('The Assessor View of the same MSEL shows no automation', async ({ blueprintAuthenticatedPage: page }) => {
      await applyBlueprintTheme(page, theme);
      seeded = await seedFacilitatorMsel(token);
      await page.goto(`${Services.Blueprint.UI}/assess?msel=${seeded.mselId}`, { waitUntil: 'domcontentloaded' });

      const assessor = page.locator('app-assessor-view');
      await expect(assessor.locator('tr').filter({ hasText: seeded.withTasks })).toBeVisible({ timeout: 30000 });
      await expect(assessor.locator('thead th').filter({ hasText: 'Automation' })).toHaveCount(0);
      await expect(assessor.getByRole('button', { name: new RegExp(`Run ${FIRST_TASK}`) })).toHaveCount(0);
      await expect(assessor.getByRole('button', { name: /^Start Move/ })).toHaveCount(0);
    });

    test('A MSEL that is not deployed offers no actions', async ({ blueprintAuthenticatedPage: page }) => {
      await applyBlueprintTheme(page, theme);
      seeded = await seedFacilitatorMsel(token, { deploy: false });
      await gotoFacilitatorPage(page, seeded.mselId);

      const view = page.locator('app-facilitator-view');
      await expect(view.getByText(/This MSEL is not deployed/)).toBeVisible({ timeout: 30000 });
      await showEvents(page, seeded.withTasks);
      await expect(view.getByRole('button', { name: /^Start Move/ })).toHaveCount(0);
      await expect(view.getByRole('button', { name: 'Pause Automation' })).toHaveCount(0);
    });

    test('After Remove Integrations the editor tab shows no runs, as a fresh deployment', async ({
      blueprintAuthenticatedPage: page,
    }) => {
      await applyBlueprintTheme(page, theme);
      seeded = await seedFacilitatorMsel(token);
      const { mselId, taskIds } = seeded;
      // Remove Integrations is offered only to a MSEL that uses Player and has a view pushed; Player has no such view,
      // so the pull only logs that it found none
      await setMselIntegrationState(mselId, { usePlayer: true, playerViewId: randomUUID() });

      // 1. Run a task from the MSEL editor's tab, so the deployment has runs, once the editor is in the MSEL's groups
      const selected = watchHubJoin(page, 'selectMsel', mselId);
      await navigateToMselSection(page, mselId, 'Facilitator View');
      await selected();
      const panel = await openAutomationPanel(page, seeded.withTasks);
      await panel.getByRole('button', { name: `Run ${FIRST_TASK}` }).click();
      await expect.poll(() => latestRunStatus(token, mselId, taskIds[CHAINED_TASK]), { timeout: 30000 }).toBe('Succeeded');
      await expect(eventRow(page, seeded.withTasks)).toContainText('2 succeeded', { timeout: 15000 });

      // 2. Remove Integrations on the Info tab, while the Facilitator View tab is not shown
      await mselSectionItem(page, 'Info').click();
      await page.getByRole('button', { name: 'Remove Integrations' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Yes' }).click();
      await expect.poll(async () => (await getMsel(token, mselId)).status, { timeout: 30000 }).toBe('Approved');

      // expect: back on the tab, without a reload, the event's tasks have not run and the MSEL is not deployed
      await mselSectionItem(page, 'Facilitator View').click();
      const view = page.locator('app-facilitator-view');
      await expect(view.getByText(/This MSEL is not deployed/)).toBeVisible({ timeout: 15000 });
      await expect(eventRow(page, seeded.withTasks)).toContainText('2 not run');
      await expect(eventRow(page, seeded.withTasks)).not.toContainText('succeeded');

      // expect: the panel lists no runs, and its tasks are not offered to run
      const after = await openAutomationPanel(page, seeded.withTasks);
      await expect(after.getByText('Run by hand')).toHaveCount(0);
      await expect(after.getByRole('button', { name: `Run ${FIRST_TASK}` })).toHaveCount(0);
      // the runs themselves are kept, in the removed deployment's history
      expect(await latestRunStatus(token, mselId, taskIds[FIRST_TASK])).toBe('Succeeded');
    });

    test('The dashboard card and the facilitate list open a running exercise', async ({
      blueprintAuthenticatedPage: page,
    }) => {
      await applyBlueprintTheme(page, theme);
      seeded = await seedFacilitatorMsel(token);

      await page.goto(Services.Blueprint.UI, { waitUntil: 'domcontentloaded' });
      const card = dashboardCard(page, 'FACILITATE');
      await expect(card).toBeVisible({ timeout: 30000 });
      await card.getByRole('button', { name: 'Facilitate Events' }).click();
      await expect(page).toHaveURL(/\/facilitate$/);

      // expect: the list has the exercise's card, which opens its Facilitator View
      const link = page.getByRole('link', { name: 'Facilitate', exact: true }).and(
        page.locator(`[title="Facilitate ${seeded.mselName}"]`)
      );
      await expect(link).toBeVisible({ timeout: 30000 });
      await link.click();
      await expect(page).toHaveURL(new RegExp(`/facilitate\\?msel=${seeded.mselId}`));
      await showEvents(page, seeded.withTasks);
    });

    // Signs in as a MSEL member (one of the worker's pool users) in its own context. The theme switch drives the
    // admin user's menu, so these role checks are theme-independent and run once.
    if (theme === 'light') {
      test.describe('as a MSEL member', () => {
        let context: BrowserContext | undefined;
        let unitId: string | undefined;

        test.afterEach(async () => {
          await context?.close();
          context = undefined;
          if (unitId) await deleteUnit(token, unitId);
          unitId = undefined;
        });

        // A MSEL role on its own grants no reads: the user also joins a unit attached to the MSEL.
        test('Access follows the MSEL role: none, Evaluator, Editor, Approver, then Facilitator', async ({
          browser,
          nonAdminUser,
        }) => {
          seeded = await seedFacilitatorMsel(token);
          const { mselId, taskIds } = seeded;

          context = await browser.newContext({ ignoreHTTPSErrors: true, storageState: { cookies: [], origins: [] } });
          const page = await context.newPage();
          // The page shows Access Denied until the roles load, so a refusal is asserted only once they have: a user
          // with no role gets a 403 for them, so wait for the response whatever its status.
          const rolesLoaded = () =>
            page.waitForResponse((r) => r.url().includes(`/api/msels/${mselId}/usermselroles`), { timeout: 30000 });
          let roles = rolesLoaded();
          await signInToBlueprintAs(
            page,
            nonAdminUser.username,
            nonAdminUser.password,
            `${Services.Blueprint.UI}/facilitate?msel=${mselId}`
          );
          await roles;

          // expect: with no role on the MSEL the page refuses, once its roles have loaded
          await expect(page.getByText('Access Denied')).toBeVisible({ timeout: 30000 });

          unitId = (await createUnit(token)).id;
          await addUnitToMsel(token, mselId, unitId);
          await addUserToUnit(token, unitId, nonAdminUser.userId);

          // expect: an Evaluator is refused too, and the MSEL editor has no Facilitator View tab for them
          const evaluator = await addUserMselRole(token, mselId, nonAdminUser.userId, 'Evaluator');
          roles = rolesLoaded();
          await page.reload();
          await roles;
          await expect(page.getByText('Access Denied')).toBeVisible({ timeout: 30000 });
          await navigateToMsel(page, mselId);
          await expect(mselSectionItem(page, 'Assessor View')).toBeVisible();
          await expect(mselSectionItem(page, 'Facilitator View')).toHaveCount(0);
          await removeUserMselRole(token, evaluator.id);

          // expect: an Editor follows the exercise, but cannot run tasks or start moves
          const editor = await addUserMselRole(token, mselId, nonAdminUser.userId, 'Editor');
          await gotoFacilitatorPage(page, mselId);
          await showEvents(page, seeded.withTasks);
          await expect(page.getByText(/You can follow the exercise here/)).toBeVisible();
          await expect(page.getByRole('button', { name: /^Start Move/ })).toHaveCount(0);
          await expect(page.getByRole('button', { name: 'Pause Automation' })).toHaveCount(0);
          const readOnly = await openAutomationPanel(page, seeded.withTasks);
          await expect(readOnly.getByRole('button', { name: `Run ${FIRST_TASK}` })).toHaveCount(0);
          await removeUserMselRole(token, editor.id);

          // expect: so does an Approver
          const approver = await addUserMselRole(token, mselId, nonAdminUser.userId, 'Approver');
          await page.reload();
          await showEvents(page, seeded.withTasks);
          await expect(page.getByText(/You can follow the exercise here/)).toBeVisible();
          await expect(page.getByRole('button', { name: /^Start Move/ })).toHaveCount(0);
          await expect(page.getByRole('button', { name: 'Pause Automation' })).toHaveCount(0);
          const approverPanel = await openAutomationPanel(page, seeded.withTasks);
          await expect(approverPanel.getByRole('button', { name: `Run ${FIRST_TASK}` })).toHaveCount(0);
          await removeUserMselRole(token, approver.id);

          // expect: a Facilitator runs a task
          await addUserMselRole(token, mselId, nonAdminUser.userId, 'Facilitator');
          await page.reload();
          const panel = await openAutomationPanel(page, seeded.withTasks);
          await panel.getByRole('button', { name: `Run ${FIRST_TASK}` }).click();
          await expect.poll(() => latestRunStatus(token, mselId, taskIds[FIRST_TASK]), { timeout: 30000 }).toBe('Succeeded');
          const run = (await listAutomationRuns(token, mselId, 'Exercise')).find((r) => r.automationTaskId === taskIds[FIRST_TASK]);
          expect(run.requestedBy).toBe(nonAdminUser.userId);
        });
      });
    }
  });
}
