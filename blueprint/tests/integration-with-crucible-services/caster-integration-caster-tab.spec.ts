// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

// spec: blueprint/blueprint-test-plan.md

import { randomUUID } from 'crypto';
import { test, expect } from '../../fixtures';
import {
  getBlueprintToken,
  createMsel,
  deleteMsel,
  updateMsel,
  getMsel,
  navigateToMsel,
  navigateToMselSection,
  tempBlueprintName,
} from '../../test-helpers';
import {
  getCasterToken,
  createNestedCasterTemplate,
  deleteCasterTemplate,
  downloadMselJson,
  importMselJson,
  getMselCasterCopy,
  captureMselCasterCopy,
  deleteCasterProjectOfDirectory,
  pushIntegrations,
  NestedCasterTemplate,
  ROOT_SHARED_FILE,
} from '../../caster-helpers';
import { setMselIntegrationState, clearMselIntegrationState } from '../../db-helpers';

/**
 * The Caster tab: the Caster directory a MSEL deploys, and the copy of it the MSEL carries in its
 * JSON file to another Caster. A workspace runs with its directory's files and those of every
 * directory above it, so the copy holds the chain from the project's root down.
 *
 * The file seeds one Caster project, `root` holding a shared file and `range` below it holding a
 * variables-only template. No test changes it: the linked directory's files and a copy are read
 * from it. Each test seeds its own MSELs. Nothing is pushed, so no terraform runs. One test creates
 * a Caster directory from a copy, with Create Caster Directory, and deletes its project after.
 */
test.describe('Caster Integration Caster Tab', () => {
  let token: string;
  let template: NestedCasterTemplate;
  let mselIds: string[] = [];
  let deployedMselIds: string[] = [];
  // directories Create Caster Directory made, whose projects are deleted after each test
  let createdDirectoryIds: string[] = [];

  test.beforeAll(async () => {
    template = await createNestedCasterTemplate(await getCasterToken());
  });

  test.afterAll(async () => {
    await deleteCasterTemplate(await getCasterToken(), template);
  });

  test.beforeEach(async () => {
    token = await getBlueprintToken();
  });

  test.afterEach(async () => {
    try {
      // a MSEL left looking deployed would queue a pull of a Player view that never existed
      for (const id of deployedMselIds) await clearMselIntegrationState(id);
      for (const id of mselIds) await deleteMsel(token, id);
      const casterToken = createdDirectoryIds.length ? await getCasterToken() : '';
      for (const id of createdDirectoryIds) await deleteCasterProjectOfDirectory(casterToken, id);
    } catch (err) {
      console.warn(`Cleanup failed: ${err}`);
    }
    mselIds = [];
    deployedMselIds = [];
    createdDirectoryIds = [];
  });

  const directoryLabel = () => `${template.projectName} / range`;
  const fileHeader = (page, path: string) => page.locator('mat-expansion-panel-header').filter({ hasText: path });

  /** Click a source radio, then move the mouse off it, since its tooltip would cover what is clicked next. */
  async function chooseSource(page, name: 'Link to Caster' | 'Store in Blueprint'): Promise<void> {
    await page.getByRole('radio', { name }).check();
    await page.mouse.move(5, 5);
  }

  /** Open a mat-select and choose an option, waiting for Caster's directory list, which is slow to come back. */
  async function choose(page, select: string, option: string): Promise<void> {
    await expect(async () => {
      await page.locator(`${select} mat-select`).click();
      await expect(page.getByRole('option', { name: option, exact: true })).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 20000 });
    await page.getByRole('option', { name: option, exact: true }).click();
  }

  const filePaths = [`root/${ROOT_SHARED_FILE.name}`, 'range/terraform.tfvars', 'range/variables.tf'];

  test('The Caster tab links a directory with Link and shows its files as Caster has them', async ({
    blueprintAuthenticatedPage: page,
  }) => {
    const msel = await createMsel(token);
    mselIds.push(msel.id);
    await updateMsel(token, msel.id, { usePlayer: true, useCaster: true });

    // 1. Open the Caster section of a new MSEL using Caster
    await navigateToMselSection(page, msel.id, 'Caster');

    // expect: a new MSEL stores its topology in Blueprint, starting from nothing, and has none yet
    await expect(page.getByRole('radio', { name: 'Store in Blueprint' })).toBeChecked({ timeout: 15000 });
    await expect(page.getByText('No copy is stored.')).toBeVisible();
    await expect(page.locator('.start-from mat-select')).toContainText('-- None --');
    await expect(page.getByRole('button', { name: 'Create Stored Copy' })).toBeDisabled();
    await expect(page.getByTitle('Save Changes')).toHaveCount(0);

    // 2. Choose Link to Caster
    await chooseSource(page, 'Link to Caster');

    // expect: the directory list, with Link off until a directory is chosen
    const link = page.getByRole('button', { name: 'Link', exact: true });
    await expect(link).toBeDisabled();

    // 3. Choose the seeded directory and link it
    await choose(page, '.link-select', directoryLabel());
    await expect(link).toBeEnabled();
    await link.click();

    // expect: the directory is linked, Link is off again, and the push will deploy it
    await expect.poll(async () => (await getMsel(token, msel.id)).casterDirectoryId).toBe(template.directoryId);
    await expect(link).toBeDisabled();
    await expect(page.getByText('The push creates a workspace in the linked directory.')).toBeVisible();

    // expect: the linked directory's files, read from Caster, the root's shared file first; nothing is stored
    await expect(page.getByRole('heading', { name: 'Caster Files' })).toBeVisible();
    await expect(page.locator('mat-expansion-panel-header .file-path')).toHaveText(filePaths, { timeout: 15000 });
    await expect(fileHeader(page, filePaths[0])).toContainText('shared from above');
    expect((await getMselCasterCopy(token, msel.id)).status).toBe(204);

    // 4. Open the directory's template file
    await fileHeader(page, 'range/variables.tf').click();

    // expect: its content as it is in Caster
    await expect(page.locator('.file-content')).toContainText('variable "blue_cell" { type = string }');

    // 5. Choose None and unlink the directory
    await choose(page, '.link-select', '-- None --');
    await page.getByRole('button', { name: 'Unlink', exact: true }).click();

    // expect: nothing is linked, so the MSEL stores its topology in Blueprint again
    await expect.poll(async () => (await getMsel(token, msel.id)).casterDirectoryId ?? null).toBeNull();
    await expect(page.getByRole('radio', { name: 'Store in Blueprint' })).toBeChecked();
    await expect(page.getByRole('heading', { name: 'Caster Files' })).toHaveCount(0);
  });

  test('Store in Blueprint, chosen over a link, copies the linked directory; Link to Caster deletes the copy', async ({
    blueprintAuthenticatedPage: page,
  }) => {
    const msel = await createMsel(token);
    mselIds.push(msel.id);
    await updateMsel(token, msel.id, { usePlayer: true, useCaster: true, casterDirectoryId: template.directoryId });

    // 1. Open the Caster section of a MSEL linking the directory, and choose Store in Blueprint
    await navigateToMselSection(page, msel.id, 'Caster');
    await expect(page.getByRole('radio', { name: 'Link to Caster' })).toBeChecked({ timeout: 15000 });
    await expect(page.locator('mat-expansion-panel-header .file-path')).toHaveText(filePaths, { timeout: 15000 });
    await chooseSource(page, 'Store in Blueprint');

    // expect: the link ends at once, and Start From offers the directory that was linked
    await expect.poll(async () => (await getMsel(token, msel.id)).casterDirectoryId ?? null).toBeNull();
    await expect(page.locator('.start-from mat-select')).toContainText(directoryLabel());
    await expect(page.getByText('No copy is stored.')).toBeVisible();

    // 2. Create the stored copy
    await page.getByRole('button', { name: 'Create Stored Copy' }).click();

    // expect: the copy names its project and the chain down to the directory, Start From is gone, and the copy
    // lists the root's shared file before the directory's own
    const details = page.locator('.copy-details');
    await expect(details).toContainText(template.projectName, { timeout: 15000 });
    await expect(details).toContainText('root / range');
    await expect(details).toContainText(template.directoryId);
    await expect(page.locator('.start-from')).toHaveCount(0);
    await expect(page.locator('mat-expansion-panel-header .file-path')).toHaveText(filePaths);
    expect((await getMselCasterCopy(token, msel.id)).status).toBe(200);
    await expect(page.getByText(/create the Caster directory from this copy before pushing or launching/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create Caster Directory' })).toBeEnabled();

    // 3. Choose Link to Caster
    await chooseSource(page, 'Link to Caster');

    // expect: a dialog asks to delete the copy, over the directory list
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Linking a Caster directory deletes the stored copy of "root / range"');
    await expect(page.locator('.link-select mat-select')).toBeVisible();

    // 4. Cancel
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    // expect: the copy stays, and is shown again
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('radio', { name: 'Store in Blueprint' })).toBeChecked();
    await expect(details).toContainText('root / range');

    // 5. Choose Link to Caster again and delete the copy
    await chooseSource(page, 'Link to Caster');
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();

    // expect: the copy is gone, and the directory list is left to choose from
    await expect(dialog).toHaveCount(0);
    await expect.poll(async () => (await getMselCasterCopy(token, msel.id)).status).toBe(204);
    await expect(page.getByRole('radio', { name: 'Link to Caster' })).toBeChecked();
    await expect(page.locator('.link-select mat-select')).toBeVisible();
  });

  test('A MSEL file from another Caster carries its copy, which Create Caster Directory creates in Caster before a push', async ({
    blueprintAuthenticatedPage: page,
  }) => {
    const source = await createMsel(token);
    mselIds.push(source.id);
    await updateMsel(token, source.id, { usePlayer: true, useCaster: true, casterDirectoryId: template.directoryId });

    // 1. Download the MSEL's JSON file
    const file = await downloadMselJson(token, source.id);

    // expect: it carries a copy of the directory and the directory above it
    expect(file.CasterExport.ProjectName).toBe(template.projectName);
    const levels = [...file.CasterExport.Directories].sort((a, b) => a.Level - b.Level);
    expect(levels.map(d => d.Name)).toEqual(['root', 'range']);
    expect(levels[0].Files.map(f => f.Name)).toEqual([ROOT_SHARED_FILE.name]);

    // 2. Import it as a file from a Caster that does not have the directory
    file.CasterDirectoryId = randomUUID();
    file.Name = tempBlueprintName('TestBP-CasterCopy');
    const report = await importMselJson(token, file);
    const imported = report.msel;
    mselIds.push(imported.id);

    // expect: the directory is dropped and the report says to create the copy in Caster before pushing
    expect(imported.casterDirectoryId).toBeNull();
    const change = report.changes.find((c: { field: string }) => c.field === 'casterDirectoryId');
    expect(change?.message).toContain(`"${template.projectName}"`);
    expect(change?.message).toContain('use Create Caster Directory on the Caster tab');

    // expect: a push is refused, since a push deploys only a linked directory and never imports a copy
    const push = await pushIntegrations(token, imported.id);
    expect(push.status).toBe(409);
    expect(push.text).toContain('has only a copy of its Caster directory');
    expect((await getMsel(token, imported.id)).casterDirectoryId ?? null).toBeNull();

    // 3. Open the imported MSEL's Config tab
    await navigateToMsel(page, imported.id);
    const casterRow = page.locator('.integration-row').filter({
      has: page.locator('mat-checkbox').filter({ hasText: /^\s*Caster\s*$/ }),
    });

    // expect: the Caster row says the copy is not yet in Caster, and Push is held until it is
    await expect(casterRow).toContainText(`a copy of ${template.projectName} / root / range, not yet created in Caster`, {
      timeout: 15000,
    });
    await expect(
      page.getByText('Use Create Caster Directory on the Caster tab to create the stored copy in Caster before pushing.')
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Push Integrations' })).toBeDisabled();

    // 4. Open the Caster tab from the Caster row
    await casterRow.getByRole('button', { name: 'Open the Caster tab' }).click();

    // expect: the stored copy, with Create Caster Directory
    await expect(page.locator('.copy-details')).toContainText('root / range', { timeout: 15000 });
    await expect(page.getByRole('radio', { name: 'Store in Blueprint' })).toBeChecked();
    const create = page.getByRole('button', { name: 'Create Caster Directory' });
    await expect(create).toBeEnabled();

    // 5. Click Create Caster Directory, and Create in the dialog
    await create.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(
      `Create the project "${template.projectName}" with the directory "root / range" in Caster, as you`
    );
    await dialog.getByRole('button', { name: 'Create', exact: true }).click();

    // expect: a new Caster project holds the copy, and the MSEL links its directory
    await expect.poll(async () => (await getMsel(token, imported.id)).casterDirectoryId ?? null, { timeout: 30000 }).not.toBeNull();
    const directoryId = (await getMsel(token, imported.id)).casterDirectoryId;
    createdDirectoryIds.push(directoryId);
    expect(directoryId).not.toBe(template.directoryId);

    // expect: the tab moves to the link, and shows the new directory's files as Caster has them
    await expect(page.getByRole('radio', { name: 'Link to Caster' })).toBeChecked({ timeout: 15000 });
    await expect(page.getByRole('heading', { name: 'Caster Files' })).toBeVisible();
    await expect(page.locator('mat-expansion-panel-header .file-path')).toHaveText(filePaths, { timeout: 15000 });
    await expect(page.getByText('The push creates a workspace in the linked directory.')).toBeVisible();
    await expect(create).toHaveCount(0);
  });

  test('The Caster tab is read only while the MSEL is deployed', async ({ blueprintAuthenticatedPage: page }) => {
    const msel = await createMsel(token);
    mselIds.push(msel.id);
    await updateMsel(token, msel.id, { usePlayer: true, useCaster: true, casterDirectoryId: template.directoryId });
    await captureMselCasterCopy(token, msel.id);
    await setMselIntegrationState(msel.id, { status: 'Deployed', playerViewId: randomUUID() });
    deployedMselIds.push(msel.id);

    // 1. Open the Caster section of the deployed MSEL
    await navigateToMselSection(page, msel.id, 'Caster');

    // expect: the linked directory and its files are shown, but nothing can change until Remove Integrations
    await expect(page.locator('.link-guid').first()).toHaveText(template.directoryId, { timeout: 15000 });
    await expect(page.getByText(/Both are locked while the integrations are deployed/)).toBeVisible();
    await expect(page.locator('mat-expansion-panel-header .file-path')).toHaveText(filePaths, { timeout: 15000 });
    await expect(page.getByRole('radio', { name: 'Link to Caster' })).toBeDisabled();
    await expect(page.getByRole('radio', { name: 'Store in Blueprint' })).toBeDisabled();
    await expect(page.locator('.link-select')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^(Link|Unlink)$/ })).toHaveCount(0);
    await expect(page.locator('.start-from')).toHaveCount(0);
  });
});
