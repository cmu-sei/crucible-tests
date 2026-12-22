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

      await page.locator('button[mattooltip="Add New Project"]').click();
      const dialog = page.getByRole('dialog', { name: 'Add Project' });
      if (await dialog.isVisible({ timeout: 5000 }).catch(() => false)) {
        await page.getByRole('textbox', { name: 'Name' }).fill('Network Test');
        // Simulate network disconnection by blocking API calls. Not before this: the error
        // another call reports can cover the Save button.
        await context.route('**/api/**', (route) => route.abort());
        await page.getByRole('button', { name: 'Save' }).click();
      }

      // Restore network — the Angular app may retry the blocked POST and actually
      // create the project.  Wait briefly for a successful 201 so we can register
      // it for cleanup.  If no such response arrives the project was never created.
      await context.unroute('**/api/**');

      try {
        const resp = await page.waitForResponse(
          (r) => r.url().includes('/api/projects') && r.request().method() === 'POST' && r.status() === 201,
          { timeout: 5000 },
        );
        await resp.json();
      } catch {
        // No project was created — nothing to clean up
      }

      cleanupCasterProject(await expectCasterProjectOpen(page, 'Network Test'));
    });
  });
}
