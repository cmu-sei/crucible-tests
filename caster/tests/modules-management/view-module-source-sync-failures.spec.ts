// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

// spec: caster/caster-test-plan.md
// seed: seed.spec.ts

import { test, expect, CASTER_THEMES, setCasterTheme } from '../../fixtures';
import {
  BLANK_MACHINE,
  BROKEN_SOURCE,
  GIT_SOURCE,
  mockModuleCatalog,
  openModulesPage,
  sourceRow,
} from './module-catalog-mock';

for (const theme of CASTER_THEMES) {
  test.describe(`${theme} theme › Modules Management`, () => {
    test('View Module Source Sync Failures', async ({ casterAuthenticatedPage: page }) => {
      await setCasterTheme(page, theme);
      await mockModuleCatalog(page, { sources: [GIT_SOURCE, BROKEN_SOURCE], modules: [BLANK_MACHINE] });

      await openModulesPage(page);

      // expect: the failing source, and only it, says so and why
      const failed = sourceRow(page, 'broken-source').locator('.mat-column-status');
      await expect(failed).toContainText('Last sync failed', { timeout: 10000 });
      await expect(failed).toContainText('fatal: repository not found');
      await expect(failed.getByRole('img', { name: /Couldn't be read\. Showing its Modules from/ })).toBeVisible();
      await expect(sourceRow(page, 'crucible-modules').locator('.mat-column-status')).toContainText('Updated');

      // expect: nothing pops up just for opening the page
      await expect(page.locator('mat-snack-bar-container')).toHaveCount(0);
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });

    test('Refresh A Module Source That Fails To Sync', async ({ casterAuthenticatedPage: page }) => {
      await setCasterTheme(page, theme);
      await mockModuleCatalog(page, { sources: [GIT_SOURCE], modules: [BLANK_MACHINE] });
      await page.route('**/api/repository/modules', (route) =>
        route.fulfill({
          status: 502,
          json: { title: 'Failed to sync Modules: fatal: repository not found', status: 502 },
        })
      );

      await openModulesPage(page);

      // 1. Refresh the source
      const refresh = page.getByRole('button', { name: 'Refresh crucible-modules' });
      await refresh.click({ timeout: 10000 });

      // expect: why, in a snack bar, not the error sheet, and Refresh can be tried again
      await expect(page.locator('mat-snack-bar-container')).toContainText(
        'Failed to sync Modules: fatal: repository not found'
      );
      await expect(page.locator('mat-bottom-sheet-container')).toHaveCount(0);
      await expect(refresh).toBeEnabled();
    });

    test('Refresh All Sources When One Fails To Sync', async ({ casterAuthenticatedPage: page }) => {
      await setCasterTheme(page, theme);
      await mockModuleCatalog(page, { sources: [GIT_SOURCE, BROKEN_SOURCE], modules: [BLANK_MACHINE] });

      await openModulesPage(page);
      await expect(sourceRow(page, 'broken-source')).toBeVisible({ timeout: 10000 });

      // 1. Refresh every source
      const reread = page.waitForRequest((r) => {
        const url = new URL(r.url());
        return url.pathname === '/api/modules' && /[?&]forceUpdate=true/i.test(url.search);
      });
      await page.getByRole('button', { name: 'Refresh All Sources' }).click();
      await reread;

      // expect: the failing source, and only it, in a snack bar
      const snackBar = page.locator('mat-snack-bar-container');
      await expect(snackBar).toContainText("Module source broken-source couldn't be read");
      await expect(snackBar).not.toContainText('crucible-modules');
      await expect(page.locator('mat-bottom-sheet-container')).toHaveCount(0);
    });

    test('View Modules With No Module Source', async ({ casterAuthenticatedPage: page }) => {
      await setCasterTheme(page, theme);
      await mockModuleCatalog(page, { sources: [], modules: [] });

      await openModulesPage(page);

      await expect(page.getByText('No module sources are configured, so there are no Modules to list.')).toBeVisible({
        timeout: 10000,
      });
      await expect(page.getByRole('button', { name: 'Refresh All Sources (not available)' })).toBeDisabled();
    });

    test('Retry After The Module Sources Fail To Load', async ({ casterAuthenticatedPage: page }) => {
      await setCasterTheme(page, theme);
      await mockModuleCatalog(page, { sources: [GIT_SOURCE], modules: [BLANK_MACHINE] });
      let failing = true;
      await page.route('**/api/modules/sources', (route) =>
        failing ? route.fulfill({ status: 500, json: { title: 'Database unavailable', status: 500 } }) : route.fallback()
      );

      await openModulesPage(page);

      // expect: the page says so, rather than that there are no sources
      const alert = page.getByRole('alert').filter({ hasText: "Couldn't load the module sources." });
      await expect(alert).toBeVisible({ timeout: 10000 });
      await expect(page.getByText('No module sources are configured')).toHaveCount(0);

      // 1. Retry once the API answers again
      failing = false;
      await alert.getByRole('button', { name: 'Retry' }).click();
      await expect(sourceRow(page, 'crucible-modules')).toBeVisible();
      await expect(alert).toHaveCount(0);
    });
  });
}
