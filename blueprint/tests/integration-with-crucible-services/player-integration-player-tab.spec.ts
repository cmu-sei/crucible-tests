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
    } catch (err) {
      console.warn(`Cleanup failed: ${err}`);
    }
    mselIds = [];
    pushedMselIds = [];
    viewIds = [];
    fileIds = [];
  });

  test('The Player tab links a view template, shows it read-only, and stores it in Blueprint', async ({
    blueprintAuthenticatedPage: page,
  }) => {
    const template = await seedTemplate();
    const msel = await seedMsel();
    const blue = await createTeam(token, msel.id, { name: 'Blue Team', shortName: 'BLUE' });

    // 1. Open the Player section of a MSEL using Player with no template
    await navigateToMselSection(page, msel.id, 'Player');

    // expect: the MSEL's own applications and files are editable, and nothing has been stored
    await expect(page.getByText('No view template has been stored in the MSEL.')).toBeVisible({ timeout: 15000 });
    await openPlayerFilesPanel(page);
    await expect(page.getByRole('button', { name: 'Choose Files' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Store in Blueprint' })).toBeDisabled();

    // 2. Choose the seeded template and save
    await page.locator('.link-select mat-select').click();
    await page.getByRole('option', { name: template.name, exact: true }).click();
    await expect(page.getByText('Changes have not been saved!')).toBeVisible();
    await page.getByRole('button', { name: 'Save Changes' }).click();

    // expect: the template is saved, and the tab shows its contents read-only in place of the MSEL's own
    await expect.poll(async () => (await getMsel(token, msel.id)).playerViewTemplateId).toBe(template.id);
    await expect(page.getByText(/The push clones the view template/)).toBeVisible();
    const applications = page.getByRole('table', { name: "The view template's applications" });
    await expect(applications.getByRole('row').filter({ hasText: 'Range Mail' })).toContainText('Blue Team (0)');
    const files = page.getByRole('table', { name: "The view template's files" });
    await expect(files.getByRole('row').filter({ hasText: 'briefing.txt' })).toContainText('Red Team');
    await expect(page.getByRole('button', { name: 'Choose Files' })).toHaveCount(0);
    await expect(page.getByTitle('Open view template in Player')).toHaveAttribute('href', new RegExp(`/view/${template.id}$`));

    // 3. Store the template in Blueprint
    await page.getByRole('button', { name: 'Store in Blueprint' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(`Store the view template ${template.name} in the MSEL?`);
    await dialog.getByRole('button', { name: 'Store' }).click();

    // expect: the template is set to None and the stored record names it
    await expect(page.locator('.copy-details')).toContainText(template.name, { timeout: 15000 });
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
    const mselFiles = await playerFiles(msel.id);
    expect(mselFiles).toEqual([expect.objectContaining({ name: 'briefing.txt', teamIds: [red.id] })]);
    await openPlayerFilesPanel(page);
    await expect(fileRow(page, 'briefing.txt')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Choose Files' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Store in Blueprint' })).toBeDisabled();

    // expect: the template in Player is untouched
    expect((await getViewFiles(playerToken, template.id)).map(f => f.id)).toEqual([template.fileId]);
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
