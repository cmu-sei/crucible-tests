// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

// spec: caster/caster-test-plan.md
// seed: seed.spec.ts

import { test, expect, CASTER_THEMES, setCasterTheme } from '../../fixtures';
import {
  BLANK_MACHINE,
  GIT_SOURCE,
  ROUTER_GATEWAY,
  mockModuleCatalog,
  moduleRow,
  openModulesPage,
} from './module-catalog-mock';

for (const theme of CASTER_THEMES) {
  test.describe(`${theme} theme › Modules Management`, () => {
    test('View Module Details and Versions', async ({ casterAuthenticatedPage: page }) => {
      await setCasterTheme(page, theme);
      await mockModuleCatalog(page, { sources: [GIT_SOURCE], modules: [BLANK_MACHINE, ROUTER_GATEWAY] });

      await openModulesPage(page);

      // 1. Open the source
      await page.getByRole('button', { name: 'Show details for crucible-modules' }).click({ timeout: 10000 });
      const hide = page.getByRole('button', { name: 'Hide details for crucible-modules' });
      await expect(hide).toHaveAttribute('aria-expanded', 'true');

      // expect: each Module's path, latest version and description
      const versioned = moduleRow(page, 'blank-machine');
      await expect(versioned.locator('.mat-column-path')).toHaveText('crucible-modules/blank-machine');
      await expect(versioned.locator('.mat-column-latestVersion')).toHaveText('v1.0.0');
      await expect(versioned.locator('.mat-column-description')).toHaveText('An empty virtual machine');

      // expect: a Module without a version says so
      await expect(moduleRow(page, 'router-gateway').locator('.mat-column-latestVersion')).toHaveText('No version');

      // 2. Close the source
      await hide.click();
      await expect(moduleRow(page, 'blank-machine')).toHaveCount(0);
    });
  });
}
