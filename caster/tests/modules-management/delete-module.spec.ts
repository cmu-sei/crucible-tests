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

const LEFTOVER = { ...ROUTER_GATEWAY, missingSince: '2026-10-13T12:00:00Z', inSource: false };

for (const theme of CASTER_THEMES) {
  test.describe(`${theme} theme › Modules Management`, () => {
    test('Delete Module', async ({ casterAuthenticatedPage: page }) => {
      await setCasterTheme(page, theme);
      await mockModuleCatalog(page, { sources: [GIT_SOURCE], modules: [BLANK_MACHINE, LEFTOVER] });

      const deleted: string[] = [];
      await page.route('**/api/modules/*', async (route) => {
        if (route.request().method() !== 'DELETE') return route.fallback();
        deleted.push(new URL(route.request().url()).pathname.split('/').pop() ?? '');
        await route.fulfill({ status: 204 });
      });

      await openModulesPage(page);

      // expect: a Module still in its source has no Delete, since the next read would bring it back
      await page.getByRole('button', { name: 'Show details for crucible-modules' }).click({ timeout: 10000 });
      await expect(moduleRow(page, 'Blank Machine')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Delete Blank Machine' })).toHaveCount(0);

      // 1. Open the Modules that are no longer in a source
      await page.getByRole('button', { name: 'Show details for Not in a configured source' }).click();
      const leftover = moduleRow(page, 'Router Gateway');
      await expect(leftover).toContainText('Not in source');
      const deleteButton = leftover.getByRole('button', { name: 'Delete Router Gateway' });

      // 2. Ask to delete one, then change your mind
      await deleteButton.click();
      const dialog = page.getByRole('dialog', { name: 'Delete Module' });
      await expect(dialog).toContainText('Are you sure that you want to delete Router Gateway?');
      await dialog.getByRole('button', { name: 'No' }).click();
      await expect(dialog).toHaveCount(0);
      await expect(leftover).toBeVisible();
      expect(deleted).toEqual([]);

      // 3. Delete it
      await deleteButton.click();
      await dialog.getByRole('button', { name: 'Delete' }).click();

      // expect: only that Module is deleted
      await expect(leftover).toHaveCount(0);
      await expect(moduleRow(page, 'Blank Machine')).toBeVisible();
      expect(deleted).toEqual([LEFTOVER.id]);
    });
  });
}
