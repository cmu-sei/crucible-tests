// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

// spec: caster/caster-test-plan.md
// seed: seed.spec.ts

import { test, expect, expectCasterProjectOpen, CASTER_THEMES, setCasterTheme } from '../../fixtures';

for (const theme of CASTER_THEMES) {
  test.describe(`${theme} theme › Error Handling and Validation`, () => {
    test('Network Error Handling', async ({ casterAuthenticatedPage: page, context, cleanupCasterProject }) => {
      await setCasterTheme(page, theme);

      await expect(page.getByText('My Projects')).toBeVisible();

      const fillProject = async () => {
        await page.locator('button[mattooltip="Add New Project"]').click();
        const dialog = page.getByRole('dialog', { name: 'Add Project' });
        await dialog.getByRole('textbox', { name: 'Name' }).fill('Network Test');
        return dialog.getByRole('button', { name: 'Save' });
      };

      // 1-2. Create a project and drop its request, as a lost connection would. Only that
      // request, so the error below can't be another call's.
      const save = await fillProject();
      await context.route('**/api/projects', (route) =>
        route.request().method() === 'POST' ? route.abort() : route.fallback()
      );
      const failed = page.waitForEvent(
        'requestfailed',
        (r) => r.method() === 'POST' && r.url().endsWith('/api/projects')
      );
      await save.click();
      await failed;

      // expect: Caster reports the error and stays on its home page
      const error = page.getByText('API Error', { exact: true });
      await expect(error).toBeVisible();
      await expect(page).not.toHaveURL(/\/projects\//);

      // 3. Restore the network and try again
      await context.unroute('**/api/projects');
      await page.keyboard.press('Escape');
      await expect(error).toHaveCount(0);
      await (await fillProject()).click();

      // expect: the project is created and opens
      cleanupCasterProject(await expectCasterProjectOpen(page, 'Network Test'));
    });
  });
}
