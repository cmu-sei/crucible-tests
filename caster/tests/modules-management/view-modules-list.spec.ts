// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

// spec: caster/caster-test-plan.md
// seed: seed.spec.ts

import { test, expect, CASTER_THEMES, setCasterTheme } from '../../fixtures';
import {
  BLANK_MACHINE,
  BROKEN_SOURCE,
  GIT_SOURCE,
  ROUTER_GATEWAY,
  mockModuleCatalog,
  moduleRow,
  openModulesPage,
  sourceRow,
} from './module-catalog-mock';

for (const theme of CASTER_THEMES) {
  test.describe(`${theme} theme › Modules Management`, () => {
    // Against the real API, whatever sources it has.
    test('View Modules List', async ({ casterAuthenticatedPage: page }) => {
      await setCasterTheme(page, theme);

      const { modules, sources } = await openModulesPage(page);
      expect(modules.status(), 'GET /api/modules').toBe(200);
      expect(sources.status(), 'GET /api/modules/sources').toBe(200);

      for (const name of ['Name', 'Status', 'Modules', 'Projects', 'Last Updated']) {
        await expect(page.getByRole('columnheader', { name, exact: true })).toBeVisible({ timeout: 10000 });
      }
      await expect(page.getByRole('textbox', { name: 'Search modules' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'About Module Sources' })).toBeVisible();
      await expect(page.getByRole('combobox', { name: 'Items per page:' })).toBeVisible();

      // expect: the API's own answer is shown: some of its sources (the table is paged), or that there are none
      const names = ((await sources.json()) as { name: string }[]).map((source) => source.name);
      if (names.length) {
        const shown = page.locator('.source-name');
        await expect(shown.first()).toBeVisible();
        expect(names).toContain(await shown.first().textContent());
      } else {
        await expect(page.getByText('No module sources are configured, so there are no Modules to list.')).toBeVisible();
      }
      await expect(page.getByText("Couldn't load the module sources.")).toHaveCount(0);
      await expect(page.locator('mat-snack-bar-container')).toHaveCount(0);
    });

    test('Search Modules', async ({ casterAuthenticatedPage: page }) => {
      await setCasterTheme(page, theme);
      await mockModuleCatalog(page, {
        sources: [GIT_SOURCE, BROKEN_SOURCE],
        modules: [BLANK_MACHINE, ROUTER_GATEWAY],
      });

      await openModulesPage(page);

      // expect: a row per source, with how many Modules each has
      const source = sourceRow(page, 'crucible-modules');
      await expect(source).toContainText('Shared Crucible Modules', { timeout: 10000 });
      await expect(source.locator('.mat-column-modules')).toHaveText('2');
      await expect(sourceRow(page, 'broken-source').locator('.mat-column-modules')).toHaveText('0');

      // expect: the Modules stay hidden until their source is opened
      await expect(moduleRow(page, 'Blank Machine')).toHaveCount(0);

      // 1. Search for a Module by name
      const search = page.getByRole('textbox', { name: 'Search modules' }).first();
      await search.fill('router gateway');

      // expect: its source opens on the match, and the other source is hidden
      await expect(moduleRow(page, 'Router Gateway')).toBeVisible();
      await expect(moduleRow(page, 'Blank Machine')).toHaveCount(0);
      await expect(source.locator('.mat-column-modules')).toHaveText('1 of 2');
      await expect(sourceRow(page, 'broken-source')).toHaveCount(0);

      // 2. Search for something no source has
      await search.fill('no-such-module');
      await expect(page.getByText('No sources or Modules match "no-such-module".')).toBeVisible();

      // 3. Clear the search
      await page.getByRole('button', { name: 'Clear Search' }).click();
      await expect(search).toHaveValue('');
      await expect(sourceRow(page, 'broken-source')).toBeVisible();
      await expect(source.locator('.mat-column-modules')).toHaveText('2');
    });
  });
}
