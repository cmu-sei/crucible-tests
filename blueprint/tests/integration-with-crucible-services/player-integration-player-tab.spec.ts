// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

// spec: blueprint/blueprint-test-plan.md

import { test, expect } from '../../fixtures';
import type { Page } from '@playwright/test';
import {
  getBlueprintToken,
  blueprintCall,
  createMsel,
  deleteMsel,
  updateMsel,
  getMsel,
  createTeam,
  listTeams,
  addUserToTeam,
  listPlayerApplications,
  navigateToMselSection,
  tempBlueprintName,
} from '../../test-helpers';
import {
  getPlayerToken,
  tokenUserId,
  createTemplateView,
  createTeam as createPlayerTeam,
  getTeamRoles,
  createViewApplication,
  addApplicationToTeam,
  uploadViewFile,
  getViewFiles,
  getViewTeams,
  getTeamUsers,
  deleteFile,
  deleteView,
  listViews,
  createApplicationTemplate,
  deleteApplicationTemplate,
} from '../../../player-helpers';

/**
 * The Player tab: the Player view template a MSEL's push clones, the Stored View that copies a template into the
 * MSEL, and the MSEL's own Player files.
 *
 * Each test seeds its own template in Player, named with tempBlueprintName so other workers' copies cannot meet it:
 * Blue Team with the Observer role showing Range Mail, and Red Team holding briefing.txt. Teardown deletes the MSELs,
 * the template's file and the template. The push test also removes the integrations, which deletes the clone.
 */
test.describe('Player Integration Player Tab', () => {
  let token: string;
  let playerToken: string;
  let mselIds: string[] = [];
  let pushedMselIds: string[] = [];
  let viewIds: string[] = [];
  let fileIds: string[] = [];
  let applicationTemplateIds: string[] = [];

  interface Template {
    id: string;
    name: string;
    blueId: string;
    redId: string;
    fileId: string;
  }

  async function seedTemplate(): Promise<Template> {
    const name = tempBlueprintName('TestBP-PlayerTemplate');
    const view = await createTemplateView(playerToken, name);
    viewIds.push(view.id);
    const observer = (await getTeamRoles(playerToken)).find(r => r.name === 'Observer');
    expect(observer, "Player's seed team roles include Observer").toBeTruthy();
    const blue = await createPlayerTeam(playerToken, view.id, 'Blue Team', observer!.id);
    const red = await createPlayerTeam(playerToken, view.id, 'Red Team');
    const mail = await createViewApplication(playerToken, view.id, {
      name: 'Range Mail',
      url: 'https://mail.example/{viewId}',
      icon: 'mdi-email',
    });
    await addApplicationToTeam(playerToken, blue.id, mail.id, 0);
    const file = await uploadViewFile(playerToken, view.id, [red.id], {
      name: 'briefing.txt',
      mimeType: 'text/plain',
      content: 'Red Team briefing',
    });
    fileIds.push(file.id);
    return { id: view.id, name, blueId: blue.id, redId: red.id, fileId: file.id };
  }

  async function seedMsel(edit: Record<string, unknown> = {}) {
    const msel = await createMsel(token);
    mselIds.push(msel.id);
    await updateMsel(token, msel.id, { usePlayer: true, ...edit });
    return msel;
  }

  async function playerFiles(mselId: string): Promise<{ id: string; name: string; teamIds: string[] }[]> {
    const r = await blueprintCall<any[]>(token, `/api/msels/${mselId}/playerfiles`);
    expect(r.ok, r.text).toBe(true);
    return r.data;
  }

  const fileRow = (page: Page, name: string) =>
    page.locator('.file-table tbody tr').filter({ has: page.getByRole('cell', { name, exact: true }) });

  /** Open the MSEL's Player Files panel, which starts collapsed like the Player Applications panel above it. */
  async function openPlayerFilesPanel(page: Page): Promise<void> {
    const header = page.locator('mat-expansion-panel-header').filter({ hasText: 'Player Files' });
    await expect(header).toHaveAttribute('aria-expanded', 'false', { timeout: 15000 });
    await header.click();
    await expect(header).toHaveAttribute('aria-expanded', 'true');
  }

  test.beforeEach(async () => {
    token = await getBlueprintToken();
    playerToken = await getPlayerToken();
  });

  test.afterEach(async () => {
    try {
      for (const id of pushedMselIds) {
        const removed = await blueprintCall(token, `/api/msels/${id}/integrations`, { method: 'DELETE' });
        if (removed.ok) {
          await expect
            .poll(async () => (await getMsel(token, id)).playerViewId ?? null, { timeout: 30000 })
            .toBeNull();
        }
      }
      for (const id of mselIds) await deleteMsel(token, id);
      for (const id of fileIds) await deleteFile(playerToken, id);
      for (const id of viewIds) await deleteView(playerToken, id);
      for (const id of applicationTemplateIds) await deleteApplicationTemplate(playerToken, id);
    } catch (err) {
      console.warn(`Cleanup failed: ${err}`);
    }
    mselIds = [];
    pushedMselIds = [];
    viewIds = [];
    fileIds = [];
    applicationTemplateIds = [];
  });

  /** The template's applications, team application order and files, each in a panel opened here. */
  async function openTemplatePanels(page: Page): Promise<void> {
    for (const title of ['Player Applications', 'Team Application Order', 'Player Files']) {
      const header = page.locator('mat-expansion-panel-header').filter({ hasText: title });
      await expect(header).toHaveAttribute('aria-expanded', 'false', { timeout: 15000 });
      await header.click();
      await expect(header).toHaveAttribute('aria-expanded', 'true');
    }
  }

  /** Click a source radio, then move the mouse off it, since its tooltip would cover what is clicked next. */
  async function chooseSource(page: Page, name: 'Link to Player' | 'Store in Blueprint'): Promise<void> {
    await page.getByRole('radio', { name }).check();
    await page.mouse.move(5, 5);
  }

  /** Open a mat-select and choose an option, once Player has answered with the list. */
  async function choose(page: Page, select: string, option: string): Promise<void> {
    await page.locator(`${select} mat-select`).click();
    await page.getByRole('option', { name: option, exact: true }).click();
  }

  test('The Player tab links a view template with Link, shows its contents read-only, and unlinks it', async ({
    blueprintAuthenticatedPage: page,
  }) => {
    const template = await seedTemplate();
    const msel = await seedMsel();

    // 1. Open the Player section of a new MSEL using Player
    await navigateToMselSection(page, msel.id, 'Player');

    // expect: a new MSEL stores its view in Blueprint, starting from nothing, with its own lists open to edit
    await expect(page.getByRole('radio', { name: 'Store in Blueprint' })).toBeChecked({ timeout: 15000 });
    await expect(page.locator('.start-from mat-select')).toContainText('-- None --');
    await expect(page.getByRole('button', { name: 'Create Stored View' })).toBeDisabled();
    await openPlayerFilesPanel(page);
    await expect(page.getByRole('button', { name: 'Choose Files' })).toBeVisible();
    await expect(page.getByTitle('Save Changes')).toHaveCount(0);

    // 2. Choose Link to Player
    await chooseSource(page, 'Link to Player');

    // expect: the template list, with Link off until a template is chosen
    const link = page.getByRole('button', { name: 'Link', exact: true });
    await expect(link).toBeDisabled();

    // 3. Choose the seeded template and link it
    await choose(page, '.link-select', template.name);
    await expect(link).toBeEnabled();
    await link.click();

    // expect: the template is linked, and Link is off again
    await expect.poll(async () => (await getMsel(token, msel.id)).playerViewTemplateId).toBe(template.id);
    await expect(link).toBeDisabled();
    await expect(page.getByText(/The push clones the view template/)).toBeVisible();
    await expect(page.getByTitle('Open view template in Player')).toHaveAttribute('href', new RegExp(`/view/${template.id}$`));

    // 4. Open the template's panels
    await openTemplatePanels(page);

    // expect: the template's application, the order each team shows its applications in, and its file, none of them
    // editable here
    const applications = page.getByRole('table', { name: "The view template's applications" });
    const mail = applications.getByRole('row').filter({ hasText: 'Range Mail' });
    await expect(mail).toContainText('https://mail.example/{viewId}');
    await expect(mail.getByRole('checkbox')).toHaveCount(2);
    await expect(mail.getByRole('checkbox').first()).toBeDisabled();
    const order = page.getByRole('table', { name: "The view template's team application order" });
    await expect(order.getByRole('row').filter({ hasText: 'Blue Team' }).locator('li')).toHaveText(['Range Mail']);
    await expect(order.getByRole('row').filter({ hasText: 'Red Team' })).toContainText('No applications');
    const files = page.getByRole('table', { name: "The view template's files" });
    await expect(files.getByRole('row').filter({ hasText: 'briefing.txt' })).toContainText('Red Team');
    await expect(page.getByRole('button', { name: 'Choose Files' })).toHaveCount(0);

    // 5. Choose None
    await choose(page, '.link-select', '-- None --');

    // expect: the button unlinks
    const unlink = page.getByRole('button', { name: 'Unlink', exact: true });
    await expect(unlink).toBeEnabled();

    // 6. Unlink the template
    await unlink.click();

    // expect: nothing is linked, so the MSEL stores its view in Blueprint again
    await expect.poll(async () => (await getMsel(token, msel.id)).playerViewTemplateId ?? null).toBeNull();
    await expect(page.getByRole('radio', { name: 'Store in Blueprint' })).toBeChecked();
  });

  test('Store in Blueprint, chosen over a link, starts from the linked template and shows the view once stored', async ({
    blueprintAuthenticatedPage: page,
  }) => {
    const template = await seedTemplate();
    const msel = await seedMsel({ playerViewTemplateId: template.id });
    const blue = await createTeam(token, msel.id, { name: 'Blue Team', shortName: 'BLUE' });
    const panel = (title: string) => page.locator('mat-expansion-panel-header').filter({ hasText: title });

    // 1. Open the Player section of a MSEL linking the template
    await navigateToMselSection(page, msel.id, 'Player');
    await expect(page.getByRole('radio', { name: 'Link to Player' })).toBeChecked({ timeout: 15000 });
    await expect(page.locator('.link-select mat-select')).toContainText(template.name);

    // 2. Choose Store in Blueprint
    await chooseSource(page, 'Store in Blueprint');

    // expect: the link ends at once, Start From offers the template that was linked, and nothing is shown below it
    // until a view is stored
    await expect.poll(async () => (await getMsel(token, msel.id)).playerViewTemplateId ?? null).toBeNull();
    await expect(page.locator('.start-from mat-select')).toContainText(template.name);
    await expect(page.getByText('No view is stored.')).toBeVisible();
    await expect(panel('Player Applications')).toHaveCount(0);
    await expect(panel('Player Files')).toHaveCount(0);

    // 3. Create the stored view
    await page.getByRole('button', { name: 'Create Stored View' }).click();

    // expect: the stored record names the template, Start From is gone, and the stored view's lists are shown
    await expect(page.locator('.copy-details')).toContainText(template.name, { timeout: 15000 });
    await expect(page.locator('.start-from')).toHaveCount(0);
    await expect(panel('Player Applications')).toBeVisible();
    const stored = await getMsel(token, msel.id);
    expect(stored.playerViewTemplateId ?? null).toBeNull();
    expect(stored.playerViewStoredFromName).toBe(template.name);

    // expect: Blue Team is matched by name and given its role, and Red Team is added
    const teams = await listTeams(token, msel.id);
    expect(teams.map(t => t.name).sort()).toEqual(['Blue Team', 'Red Team']);
    expect(teams.find(t => t.name === 'Blue Team')).toMatchObject({ id: blue.id, playerTeamRoleName: 'Observer' });
    const red = teams.find(t => t.name === 'Red Team');

    // expect: the template's application and file are now the MSEL's, and editable on the tab
    expect((await listPlayerApplications(token, msel.id)).map(a => a.name)).toEqual(['Range Mail']);
    expect(await playerFiles(msel.id)).toEqual([expect.objectContaining({ name: 'briefing.txt', teamIds: [red.id] })]);
    await openPlayerFilesPanel(page);
    await expect(fileRow(page, 'briefing.txt')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Choose Files' })).toBeVisible();

    // expect: the template in Player is untouched
    expect((await getViewFiles(playerToken, template.id)).map(f => f.id)).toEqual([template.fileId]);
  });

  test('Create Stored View with None, chosen over a link, opens an empty view to fill in', async ({
    blueprintAuthenticatedPage: page,
  }) => {
    const template = await seedTemplate();
    const msel = await seedMsel({ playerViewTemplateId: template.id });
    const panel = (title: string) => page.locator('mat-expansion-panel-header').filter({ hasText: title });

    // 1. Choose Store in Blueprint over the link, then None
    await navigateToMselSection(page, msel.id, 'Player');
    await expect(page.getByRole('radio', { name: 'Link to Player' })).toBeChecked({ timeout: 15000 });
    await chooseSource(page, 'Store in Blueprint');
    await expect(page.locator('.start-from mat-select')).toContainText(template.name);
    await choose(page, '.start-from', '-- None --');

    // expect: nothing is copied in
    await expect(page.getByText('Nothing is copied in; add the applications and files yourself')).toBeVisible();
    await expect(panel('Player Applications')).toHaveCount(0);

    // 2. Create the stored view
    await page.getByRole('button', { name: 'Create Stored View' }).click();

    // expect: the MSEL's own, empty lists open, and nothing was copied from the template
    await expect(panel('Player Applications')).toBeVisible();
    await openPlayerFilesPanel(page);
    await expect(page.getByText('The MSEL has no Player files.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create Stored View' })).toBeDisabled();
    expect(await listPlayerApplications(token, msel.id)).toEqual([]);
    expect((await getMsel(token, msel.id)).playerViewStoredFromName ?? null).toBeNull();
  });

  test('Link to Player, chosen over a stored view, deletes what the planner checks', async ({
    blueprintAuthenticatedPage: page,
  }) => {
    const template = await seedTemplate();
    const msel = await seedMsel();
    const store = await blueprintCall(token, `/api/msels/${msel.id}/player/store?templateId=${template.id}`, {
      method: 'POST',
    });
    expect(store.ok, store.text).toBe(true);
    expect((await listTeams(token, msel.id)).map(t => t.name).sort()).toEqual(['Blue Team', 'Red Team']);

    // 1. Open the Player section of the MSEL storing the template's view, and choose Link to Player
    await navigateToMselSection(page, msel.id, 'Player');
    await expect(page.getByRole('radio', { name: 'Store in Blueprint' })).toBeChecked({ timeout: 15000 });
    await expect(page.locator('.copy-details')).toContainText(template.name);
    await chooseSource(page, 'Link to Player');

    // expect: a dialog asks what to delete, over the template list; the applications and files are checked, the
    // teams are not, and the button deletes
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Link to Player' })).toBeVisible();
    await expect(page.locator('.link-select mat-select')).toBeVisible();
    const applications = dialog.getByRole('checkbox', { name: 'Player Applications (1)' });
    const files = dialog.getByRole('checkbox', { name: 'Player Files (1)' });
    const teams = dialog.getByRole('checkbox', { name: 'Teams, with their Player roles and members (2)' });
    await expect(applications).toBeChecked();
    await expect(files).toBeChecked();
    await expect(teams).not.toBeChecked();
    await expect(dialog.getByRole('button', { name: 'Delete', exact: true })).toBeVisible();

    // 2. Cancel
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    // expect: the stored view stays, and is shown again
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('radio', { name: 'Store in Blueprint' })).toBeChecked();
    await expect(page.locator('.copy-details')).toContainText(template.name);

    // 3. Choose Link to Player again, keep the files, delete the teams too, and delete
    await chooseSource(page, 'Link to Player');
    await files.uncheck();
    await teams.check();
    await expect(dialog).toContainText('Deleting the teams also deletes everything the MSEL gives them');
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();

    // expect: the applications and teams are gone, the file stays, and the template list is left to choose from
    await expect(dialog).toHaveCount(0);
    await expect.poll(async () => (await listPlayerApplications(token, msel.id)).length).toBe(0);
    expect(await listTeams(token, msel.id)).toEqual([]);
    expect((await playerFiles(msel.id)).map(f => f.name)).toEqual(['briefing.txt']);
    await expect(page.getByRole('radio', { name: 'Link to Player' })).toBeChecked();
    await expect(page.locator('.link-select mat-select')).toBeVisible();

    // 4. Go back to the stored view, then choose Link to Player and check nothing
    await chooseSource(page, 'Store in Blueprint');
    await openPlayerFilesPanel(page);
    await expect(fileRow(page, 'briefing.txt')).toBeVisible();
    await chooseSource(page, 'Link to Player');
    await dialog.getByRole('checkbox', { name: 'Player Applications (0)' }).uncheck();
    await files.uncheck();

    // expect: the button goes on without deleting
    const goOn = dialog.getByRole('button', { name: 'Continue', exact: true });
    await expect(goOn).toBeVisible();
    await goOn.click();

    // expect: the file stays, and the template list is left to choose from
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('radio', { name: 'Link to Player' })).toBeChecked();
    expect((await playerFiles(msel.id)).map(f => f.name)).toEqual(['briefing.txt']);
  });

  test("Player's own application template, whose URL has Player's placeholders, adds to a stored view", async ({
    blueprintAuthenticatedPage: page,
  }) => {
    const applicationTemplate = await createApplicationTemplate(playerToken, {
      name: tempBlueprintName('TestBP-PlayerAppTemplate'),
      url: 'https://vm.example/views/{viewId}?team={teamName}',
      icon: 'mdi-monitor',
    });
    applicationTemplateIds.push(applicationTemplate.id);
    const msel = await seedMsel();

    // 1. Open the Player Applications panel and add from Player's template
    await navigateToMselSection(page, msel.id, 'Player');
    const header = page.locator('mat-expansion-panel-header').filter({ hasText: 'Player Applications' });
    await header.click({ timeout: 15000 });
    await page.getByTitle('Add Player Application').click();
    await page.getByRole('menuitem', { name: applicationTemplate.name, exact: true }).click();

    // expect: the dialog takes Player's placeholders, which Player fills in
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Filled in by Player: {viewId}, {viewName}, {teamId}, {teamName}')).toBeVisible();

    // 2. Save it
    await dialog.getByRole('button', { name: 'Save' }).click();

    // expect: no unknown-variable error, and the MSEL has the application with the URL as Player's template has it
    await expect(page.getByText(/Unknown variable/)).toHaveCount(0);
    await expect
      .poll(async () => (await listPlayerApplications(token, msel.id)).map(a => a.url))
      .toEqual(['https://vm.example/views/{viewId}?team={teamName}']);
  });

  test("The Player Files list uploads, renames, re-teams, downloads and deletes the MSEL's files", async ({
    blueprintAuthenticatedPage: page,
  }) => {
    const msel = await seedMsel();
    const blue = await createTeam(token, msel.id, { name: 'Blue Team', shortName: 'BLUE' });
    const red = await createTeam(token, msel.id, { name: 'Red Team', shortName: 'RED' });

    // 1. Open the Player section and choose a file
    await navigateToMselSection(page, msel.id, 'Player');
    await openPlayerFilesPanel(page);
    await expect(page.getByText('The MSEL has no Player files.')).toBeVisible({ timeout: 15000 });
    await page.locator('app-player-file-list input[type="file"]').setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Exercise notes'),
    });

    // expect: the file is staged, and waits for a team
    await expect(page.getByRole('list', { name: 'Files to upload' })).toContainText('notes.txt');
    await expect(page.getByRole('button', { name: 'Upload' })).toBeDisabled();

    // 2. Give it to Blue Team and upload it
    await page.locator('.team-select mat-select').click();
    await page.getByRole('option', { name: 'BLUE', exact: true }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Upload' }).click();

    // expect: the file is listed and stored on Blue Team
    await expect(fileRow(page, 'notes.txt')).toContainText('14 B');
    await expect.poll(async () => (await playerFiles(msel.id)).map(f => f.teamIds)).toEqual([[blue.id]]);

    // 3. Add Red Team to the file
    await fileRow(page, 'notes.txt').locator('mat-select').click();
    await page.getByRole('option', { name: 'RED', exact: true }).click();
    await page.keyboard.press('Escape');

    // expect: the file is on both teams
    await expect
      .poll(async () => (await playerFiles(msel.id))[0].teamIds.slice().sort())
      .toEqual([blue.id, red.id].sort());

    // 4. Rename it, keeping its extension
    await page.getByRole('button', { name: 'Rename notes.txt' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('textbox', { name: 'Name' })).toHaveValue('notes');
    await dialog.getByRole('textbox', { name: 'Name' }).fill('notes-v2');
    await dialog.getByRole('button', { name: 'Rename' }).click();

    // expect: the new name, with the extension kept
    await expect(fileRow(page, 'notes-v2.txt')).toBeVisible();
    await expect.poll(async () => (await playerFiles(msel.id)).map(f => f.name)).toEqual(['notes-v2.txt']);

    // 5. Download it
    const downloading = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download notes-v2.txt' }).click();

    // expect: the file under its name
    expect((await downloading).suggestedFilename()).toBe('notes-v2.txt');

    // 6. Delete it
    await page.getByRole('button', { name: 'Delete notes-v2.txt' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();

    // expect: the MSEL has no files
    await expect(page.getByText('The MSEL has no Player files.')).toBeVisible();
    expect(await playerFiles(msel.id)).toEqual([]);
  });

  test("Pushing a MSEL with a view template clones it and adds the MSEL's teams and members", async () => {
    const template = await seedTemplate();
    const msel = await seedMsel({ playerViewTemplateId: template.id });
    const me = tokenUserId(token);
    const blue = await createTeam(token, msel.id, { name: 'Blue Team', shortName: 'BLUE' });
    await addUserToTeam(token, blue.id, me);
    await createTeam(token, msel.id, { name: 'Green Team', shortName: 'GREEN' });

    // 1. Push the MSEL's integrations
    const push = await blueprintCall(token, `/api/msels/${msel.id}/integrations`, { method: 'POST' });
    expect(push.ok, push.text).toBe(true);
    pushedMselIds.push(msel.id);

    // expect: the MSEL deploys to a view of its own, not the template. The view's id is recorded as soon as the
    // clone exists, before its teams and members are added, so the push is done only once the MSEL is Deployed.
    await expect
      .poll(async () => (await getMsel(token, msel.id)).status, { timeout: 60000 })
      .toBe('Deployed');
    const deployed = await getMsel(token, msel.id);
    expect(deployed.playerViewId).not.toBe(template.id);
    expect(deployed.playerIntegrationType).toBe('Clone');

    // expect: the clone has the template's teams, with Green Team added, and the MSEL's member on its Blue Team
    const cloneTeams = await getViewTeams(playerToken, deployed.playerViewId);
    expect(cloneTeams.map(t => t.name).sort()).toEqual(['Blue Team', 'Green Team', 'Red Team']);
    const cloneBlue = cloneTeams.find(t => t.name === 'Blue Team')!;
    expect(cloneBlue.id).not.toBe(template.blueId);
    expect((await getTeamUsers(playerToken, cloneBlue.id)).map(u => u.id)).toContain(me);

    // expect: the clone has the template's file
    expect((await getViewFiles(playerToken, deployed.playerViewId)).map(f => f.name)).toEqual(['briefing.txt']);

    // 2. Remove the integrations
    const removed = await blueprintCall(token, `/api/msels/${msel.id}/integrations`, { method: 'DELETE' });
    expect(removed.ok, removed.text).toBe(true);
    pushedMselIds = [];

    // expect: the clone is deleted, and the template keeps its file
    await expect
      .poll(async () => (await getMsel(token, msel.id)).playerViewId ?? null, { timeout: 30000 })
      .toBeNull();
    expect((await listViews(playerToken)).map(v => v.id)).not.toContain(deployed.playerViewId);
    expect((await getViewFiles(playerToken, template.id)).map(f => f.id)).toEqual([template.fileId]);
  });
});
