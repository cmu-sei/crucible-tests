// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

// spec: alloy/alloy-test-plan.md
// seed: seed.spec.ts

import { test, expect } from '../../fixtures';
import { authenticateWithKeycloak, Services } from '../../../shared-fixtures';
import { ALLOY_THEMES, applyAlloyTheme, createTestEventTemplate, deleteEventTemplateByName, findEventTemplateEditButton, waitForDialogOpen } from '../../test-helpers';

for (const theme of ALLOY_THEMES) {
  test.describe(`${theme} theme › Error Handling and Validation`, () => {
    // Track the template seeded for this test so it can be cleaned up.
    let seededTemplateName: string | null = null;

    test.afterEach(async ({ page }) => {
      if (seededTemplateName) {
        await deleteEventTemplateByName(page, seededTemplateName);
        seededTemplateName = null;
      }
    });

    test('Data Type Validation', async ({ page }) => {
      // 1. Open a form with typed fields (numeric duration field)
      await authenticateWithKeycloak(page, Services.Alloy.UI);
      await applyAlloyTheme(page, theme);
      await page.goto(`${Services.Alloy.UI}/admin`);
      await expect(page.getByRole('heading', { name: 'Administration' })).toBeVisible();

      // Seed a template so the test never depends on pre-existing data — an empty
      // list previously made the `Edit: .first()` click time out.
      await expect(page.getByRole('table')).toBeVisible();
      seededTemplateName = `Data Type Test ${Date.now()}`;
      await createTestEventTemplate(page, seededTemplateName);

      // Open the seeded template's edit dialog
      await (await findEventTemplateEditButton(page, seededTemplateName)).click();

      // expect: Form is displayed
      const editDialog = page.getByRole('dialog', { name: 'Edit Event Template' });
      await waitForDialogOpen(editDialog);

      // 2. The Duration Hours field is a spinbutton (number input)
      const durationField = editDialog.getByRole('spinbutton', { name: 'Duration Hours' });
      await expect(durationField).toBeVisible();

      // 3. Enter valid numeric data
      await durationField.fill('5');
      await expect(durationField).toHaveValue('5');

      // expect: Validation passes for valid numeric input

      // Cancel without saving
      await editDialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(editDialog).toBeHidden();
    });
  });
}