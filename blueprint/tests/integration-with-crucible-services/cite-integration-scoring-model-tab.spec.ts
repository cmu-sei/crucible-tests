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
  navigateToMselSection,
  tempBlueprintName,
} from '../../test-helpers';
import { seedScoringModel, apiDeleteScoringModel } from '../../../cite/fixtures';

/**
 * The Scoring Model tab: the CITE scoring model a MSEL links, shown read-only as CITE has it, or the scoring model
 * the MSEL stores in Blueprint, started from nothing, a preset or a copy of a CITE model.
 *
 * Each test seeds its own CITE scoring model, named with tempBlueprintName so other workers' copies cannot meet it,
 * and its own MSEL using CITE. Teardown deletes both. Nothing is pushed.
 */
test.describe('CITE Integration Scoring Model Tab', () => {
  let token: string;
  let mselIds: string[] = [];
  let scoringModelIds: string[] = [];

  async function seedCiteModel(): Promise<{ id: string; description: string }> {
    const description = tempBlueprintName('TestBP-ScoringModel');
    const id = await seedScoringModel(description);
    scoringModelIds.push(id);
    return { id, description };
  }

  async function seedMsel(): Promise<{ id: string }> {
    const msel = await createMsel(token);
    mselIds.push(msel.id);
    await updateMsel(token, msel.id, { useCite: true });
    return msel;
  }

  /** Click a source radio, then move the mouse off it, since its tooltip would cover what is clicked next. */
  async function chooseSource(page: Page, name: 'Link to CITE' | 'Store in Blueprint'): Promise<void> {
    await page.getByRole('radio', { name }).check();
    await page.mouse.move(5, 5);
  }

  /** Open a mat-select and choose an option, once Blueprint has the CITE models to list. */
  async function choose(page: Page, select: string, option: string): Promise<void> {
    await expect(async () => {
      await page.locator(`${select} mat-select`).click();
      await expect(page.getByRole('option', { name: option, exact: true })).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 20000 });
    await page.getByRole('option', { name: option, exact: true }).click();
  }

  test.beforeEach(async () => {
    token = await getBlueprintToken();
  });

  test.afterEach(async () => {
    try {
      for (const id of mselIds) await deleteMsel(token, id);
      for (const id of scoringModelIds) await apiDeleteScoringModel(id);
    } catch (err) {
      console.warn(`Cleanup failed: ${err}`);
    }
    mselIds = [];
    scoringModelIds = [];
  });

  test('The Scoring Model tab links a CITE model with Link, shows it read-only, and unlinks it', async ({
    blueprintAuthenticatedPage: page,
  }) => {
    const citeModel = await seedCiteModel();
    const msel = await seedMsel();

    // 1. Open the Scoring Model section of a new MSEL using CITE
    await navigateToMselSection(page, msel.id, 'Scoring Model');

    // expect: a new MSEL stores its scoring model in Blueprint, starting from nothing, and has none yet
    await expect(page.getByRole('radio', { name: 'Store in Blueprint' })).toBeChecked({ timeout: 15000 });
    await expect(page.locator('.start-from mat-select')).toContainText('-- None --');
    await expect(page.getByRole('button', { name: 'Create Scoring Model' })).toBeDisabled();
    await expect(page.getByTitle('Save Changes')).toHaveCount(0);

    // 2. Choose Link to CITE
    await chooseSource(page, 'Link to CITE');

    // expect: the CITE model list, with Link off until a model is chosen
    const link = page.getByRole('button', { name: 'Link', exact: true });
    await expect(link).toBeDisabled();

    // 3. Choose the seeded model and link it
    await choose(page, '.link-select', citeModel.description);
    await expect(link).toBeEnabled();
    await link.click();

    // expect: the model is linked, Link is off again, and the model is shown as CITE has it, none of it editable
    await expect.poll(async () => (await getMsel(token, msel.id)).citeScoringModelId).toBe(citeModel.id);
    await expect(link).toBeDisabled();
    await expect(page.getByRole('heading', { name: 'Linked Scoring Model' })).toBeVisible();
    const description = page
      .locator('app-msel-scoring-model-editor')
      .getByRole('textbox', { name: /Scoring Model Description/ });
    await expect(description).toHaveValue(citeModel.description, { timeout: 15000 });
    await expect(description).toBeDisabled();
    // reading it stores nothing in Blueprint
    expect((await blueprintCall(token, `/api/msels/${msel.id}/scoringmodel`)).status).toBe(204);

    // 4. Choose None and unlink the model
    await choose(page, '.link-select', '-- None --');
    await page.getByRole('button', { name: 'Unlink', exact: true }).click();

    // expect: nothing is linked, so the MSEL stores its scoring model in Blueprint again
    await expect.poll(async () => (await getMsel(token, msel.id)).citeScoringModelId ?? null).toBeNull();
    await expect(page.getByRole('radio', { name: 'Store in Blueprint' })).toBeChecked();
    await expect(page.getByRole('heading', { name: 'Linked Scoring Model' })).toHaveCount(0);
  });

  test('Store in Blueprint, chosen over a link, copies the linked CITE model; Link to CITE deletes the copy', async ({
    blueprintAuthenticatedPage: page,
  }) => {
    const citeModel = await seedCiteModel();
    const msel = await seedMsel();
    const linked = await blueprintCall(token, `/api/msels/${msel.id}/scoringmodel/link`, {
      method: 'PUT',
      body: { citeScoringModelId: citeModel.id },
    });
    expect(linked.ok, linked.text).toBe(true);

    // 1. Open the Scoring Model section of a MSEL linking the model, and choose Store in Blueprint
    await navigateToMselSection(page, msel.id, 'Scoring Model');
    await expect(page.getByRole('radio', { name: 'Link to CITE' })).toBeChecked({ timeout: 15000 });
    await expect(page.locator('.link-select mat-select')).toContainText(citeModel.description);
    await chooseSource(page, 'Store in Blueprint');

    // expect: the link ends at once, and Start From offers the model that was linked
    await expect.poll(async () => (await getMsel(token, msel.id)).citeScoringModelId ?? null).toBeNull();
    await expect(page.locator('.start-from mat-select')).toContainText(citeModel.description);

    // 2. Create the scoring model
    await page.getByRole('button', { name: 'Create Scoring Model' }).click();

    // expect: the MSEL's own copy of the model, with no Start From or Replace left to start over with
    await expect(page.locator('.authored-summary')).toContainText(citeModel.description, { timeout: 15000 });
    await expect(page.locator('.start-from')).toHaveCount(0);
    await expect(page.getByText('Replace With')).toHaveCount(0);
    const own = await blueprintCall<any>(token, `/api/msels/${msel.id}/scoringmodel`);
    expect(own.status).toBe(200);
    expect(own.data.description).toBe(citeModel.description);

    // 3. Choose Link to CITE
    await chooseSource(page, 'Link to CITE');

    // expect: a dialog asks to delete the MSEL's own model, over the CITE model list
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(`Linking a CITE scoring model deletes "${citeModel.description}"`);
    await expect(page.locator('.link-select mat-select')).toBeVisible();

    // 4. Cancel
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    // expect: the MSEL's own model stays, and is shown again
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('radio', { name: 'Store in Blueprint' })).toBeChecked();
    await expect(page.locator('.authored-summary')).toContainText(citeModel.description);

    // 5. Choose Link to CITE again and delete the MSEL's own model
    await chooseSource(page, 'Link to CITE');
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();

    // expect: the model is gone, and the CITE model list is left to choose from
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(async () => (await blueprintCall(token, `/api/msels/${msel.id}/scoringmodel`)).status)
      .toBe(204);
    await expect(page.getByRole('radio', { name: 'Link to CITE' })).toBeChecked();
    await expect(page.locator('.link-select mat-select')).toBeVisible();
  });
});
