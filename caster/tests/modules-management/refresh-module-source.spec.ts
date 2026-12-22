// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

// spec: caster/caster-test-plan.md
// seed: seed.spec.ts

import { test, expect, CASTER_THEMES, setCasterTheme } from '../../fixtures';
import { BLANK_MACHINE, GIT_SOURCE, mockModuleCatalog, moduleRow, openModulesPage } from './module-catalog-mock';

for (const theme of CASTER_THEMES) {
  test.describe(`${theme} theme › Modules Management`, () => {
    test('Refresh A Module Source To Get A New Version', async ({ casterAuthenticatedPage: page }) => {
      await setCasterTheme(page, theme);
      const catalog = { sources: [GIT_SOURCE], modules: [BLANK_MACHINE] };
      await mockModuleCatalog(page, catalog);

      // A new version tag is in the repository: the sync is what makes the API list it.
      let synced: unknown;
      await page.route('**/api/repository/modules', async (route) => {
        synced = { method: route.request().method(), body: route.request().postDataJSON() };
        catalog.modules = [{ ...BLANK_MACHINE, latestVersion: 'v1.1.0' }];
        // The sync itself answers with no body.
        await route.fulfill({ status: 200, body: '' });
      });

      await openModulesPage(page);
      await page.getByRole('button', { name: 'Show details for crucible-modules' }).click({ timeout: 10000 });
      const version = moduleRow(page, 'Blank Machine').locator('.mat-column-latestVersion');
      await expect(version).toHaveText('v1.0.0');

      // 1. Refresh the source
      await page.getByRole('button', { name: 'Refresh crucible-modules' }).click();

      // expect: that source is synced, and the open list shows the new version
      await expect(version).toHaveText('v1.1.0');
      expect(synced).toEqual({ method: 'POST', body: { id: 'crucible-modules' } });
      await expect(page.getByRole('button', { name: 'Refresh crucible-modules' })).toBeEnabled();
      await expect(page.locator('mat-snack-bar-container')).toHaveCount(0);
      await expect(page.locator('mat-bottom-sheet-container')).toHaveCount(0);
    });
  });
}
