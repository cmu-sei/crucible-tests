// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

// spec: caster/caster-test-plan.md
// seed: seed.spec.ts

import { test, expect, CASTER_THEMES, setCasterTheme } from '../../fixtures';
import {
  BLANK_MACHINE,
  GITLAB_SOURCE,
  type MockModule,
  mockModuleCatalog,
  moduleRow,
  openModulesPage,
} from './module-catalog-mock';

// A GitLab Module's path is its project's, not one under the source's name.
const GITLAB_MODULE: MockModule = { ...BLANK_MACHINE, name: 'gitlab-machine', path: 'terraform/gitlab-machine' };

for (const theme of CASTER_THEMES) {
  test.describe(`${theme} theme › Modules Management`, () => {
    test('Add A GitLab Project', async ({ casterAuthenticatedPage: page }) => {
      await setCasterTheme(page, theme);
      const catalog = { sources: [GITLAB_SOURCE], modules: [] as MockModule[] };
      await mockModuleCatalog(page, catalog);

      let synced: unknown;
      await page.route('**/api/repository/modules', async (route) => {
        synced = route.request().postDataJSON();
        catalog.modules = [GITLAB_MODULE];
        await route.fulfill({ status: 200, body: '' });
      });

      await openModulesPage(page);
      await page.getByRole('button', { name: 'Show details for legacy-gitlab' }).click({ timeout: 10000 });
      await expect(page.getByText('No GitLab projects have been added yet.')).toBeVisible();

      // 1. Open the dialog
      await page.getByRole('button', { name: 'Add a GitLab Project' }).click();
      const dialog = page.getByRole('dialog');
      const projectId = dialog.getByRole('textbox', { name: 'GitLab Project ID' });
      const sync = dialog.getByRole('button', { name: 'Sync' });
      await expect(sync).toBeDisabled();

      // 2. Enter something that is not an ID
      await projectId.fill('not-a-number');
      await projectId.blur();
      await expect(dialog.getByText('GitLab Project ID must be a number.')).toBeVisible();
      await expect(sync).toBeDisabled();

      // 3. Enter a project's ID
      await projectId.fill('1234');
      await sync.click();

      // expect: that project is synced and its Module is listed
      await expect(dialog).toHaveCount(0);
      await expect(moduleRow(page, 'gitlab-machine')).toContainText('terraform/gitlab-machine');
      expect(synced).toEqual({ id: '1234' });
    });

    test('Add A GitLab Project That Does Not Exist', async ({ casterAuthenticatedPage: page }) => {
      await setCasterTheme(page, theme);
      await mockModuleCatalog(page, { sources: [GITLAB_SOURCE], modules: [] });
      await page.route('**/api/repository/modules', (route) =>
        route.fulfill({ status: 404, json: { title: 'GitLab project 9999 was not found', status: 404 } })
      );

      await openModulesPage(page);
      await page.getByRole('button', { name: 'Add a GitLab Project' }).click({ timeout: 10000 });
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('textbox', { name: 'GitLab Project ID' }).fill('9999');
      await dialog.getByRole('button', { name: 'Sync' }).click();

      // expect: the API's answer in a snack bar, not the error sheet
      await expect(page.locator('mat-snack-bar-container')).toContainText('GitLab project 9999 was not found');
      await expect(page.locator('mat-bottom-sheet-container')).toHaveCount(0);
    });
  });
}
