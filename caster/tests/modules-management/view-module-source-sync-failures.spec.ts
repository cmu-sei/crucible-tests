// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

// spec: caster/caster-test-plan.md
// seed: seed.spec.ts

import { test, expect, CASTER_THEMES, setCasterTheme } from '../../fixtures';
import {
  BLANK_MACHINE,
  BROKEN_SOURCE,
  BROKEN_SOURCE_MODULE,
  GIT_SOURCE,
  mockModuleCatalog,
  moduleRow,
  openModulesPage,
  sourceRow,
} from './module-catalog-mock';

for (const theme of CASTER_THEMES) {
  test.describe(`${theme} theme › Modules Management`, () => {
    test('View Module Source Sync Failures', async ({ casterAuthenticatedPage: page }) => {
      await setCasterTheme(page, theme);
      await mockModuleCatalog(page, {
        sources: [GIT_SOURCE, BROKEN_SOURCE],
        modules: [BLANK_MACHINE, BROKEN_SOURCE_MODULE],
      });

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

      // 1. Open the failing source
      await page.getByRole('button', { name: 'Show details for broken-source' }).click();

      // expect: the Modules from its last good sync are still listed
      await expect(moduleRow(page, 'Web Server')).toBeVisible();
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
      const healthy = { ...BROKEN_SOURCE, error: null };
      const catalog = { sources: [GIT_SOURCE, healthy], modules: [BLANK_MACHINE] };
      await mockModuleCatalog(page, catalog);

      await openModulesPage(page);
      const status = sourceRow(page, 'broken-source').locator('.mat-column-status');
      await expect(status).toContainText('Updated');

      // 1. Refresh every source: one can no longer be read
      catalog.sources = [GIT_SOURCE, BROKEN_SOURCE];
      await page.getByRole('button', { name: 'Refresh All Sources' }).click();

      // expect: the newly failing source, and only it, in a snack bar and in its row
      const snackBar = page.locator('mat-snack-bar-container');
      await expect(snackBar).toContainText("Module source broken-source couldn't be read");
      await expect(snackBar).not.toContainText('crucible-modules');
      await expect(status).toContainText('Last sync failed');
      // The API only knows how a sync went once the forced read is done.
      const [readEnd, asked] = await page.evaluate(() => {
        const calls = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
        const forced = calls.find((c) => {
          const url = new URL(c.name);
          return (
            url.pathname.endsWith('/api/modules') &&
            [...url.searchParams].some(([k, v]) => k.toLowerCase() === 'forceupdate' && v === 'true')
          );
        });
        return [forced?.responseEnd, calls.filter((c) => c.name.endsWith('/api/modules/sources')).pop()?.startTime];
      });
      expect(readEnd, 'the forced read was made').toBeGreaterThan(0);
      expect(asked).toBeGreaterThanOrEqual(readEnd ?? Infinity);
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
  });
}
