// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

// spec: topomojo/topomojo-test-plan.md
// seed: seed.spec.ts

import { test, expect, topomojoNavLink } from '../../fixtures';
import { createTopoMojoUser, deleteTopoMojoUser, getTopoMojoAdminToken } from '../../../topomojo-helpers';

test.describe('Admin Panel', () => {
  let userId: string | undefined;
  const userName = `E2E ApiKey User ${Date.now()}`;

  test.beforeEach(async () => {
    // A TopoMojo user record of its own (no Keycloak account); deleting it deletes its keys.
    userId = (await createTopoMojoUser(await getTopoMojoAdminToken(), userName)).id;
  });

  test.afterEach(async () => {
    if (userId) await deleteTopoMojoUser(await getTopoMojoAdminToken(), userId);
    userId = undefined;
  });

  test('Admin - Revoke API Key', async ({ topomojoAuthenticatedPage: page }) => {
    // 1. Open the user's details, where their API keys are managed
    await topomojoNavLink(page, 'Admin').click();
    await page.locator('app-admin').getByRole('link', { name: 'Users', exact: true }).click();
    const browser = page.locator('app-user-browser');
    await browser.getByRole('searchbox', { name: 'Search users' }).fill(userName);
    const row = browser.locator('div.row', { hasText: userId! });
    await expect(row.getByText(userName, { exact: true })).toBeVisible();
    // The key list loads a moment after the details open.
    const loaded = page.waitForResponse(
      (r) => r.request().method() === 'GET' && /\/api\/user\/.*key/i.test(new URL(r.url()).pathname)
    );
    await row.getByRole('button', { name: 'Expand to view user details and role settings.' }).click();
    expect((await loaded).ok()).toBe(true);
    const keys = row.locator('app-apikeys');
    const listed = keys.getByText(/^— \d{4}-\d{2}-\d{2}T/);
    await expect(keys.getByRole('button', { name: 'Generate' })).toBeVisible();
    await expect(listed).toHaveCount(0);

    await keys.getByRole('button', { name: 'Generate' }).click();
    await expect(listed).toHaveCount(1);

    // 2. Delete the key, then cancel
    const deletes: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'DELETE') deletes.push(r.url());
    });
    await keys.getByRole('button', { name: 'Delete' }).click();
    await keys.getByRole('button', { name: 'Cancel' }).click();
    await expect(keys.getByRole('button', { name: 'Confirm' })).toHaveCount(0);
    await expect(keys.getByRole('button', { name: 'Delete' })).toBeEnabled();
    expect(deletes).toEqual([]);
    await expect(listed).toHaveCount(1);

    // 3. Delete the key and confirm
    await keys.getByRole('button', { name: 'Delete' }).click();
    const deleted = page.waitForResponse((r) => r.request().method() === 'DELETE');
    await keys.getByRole('button', { name: 'Confirm' }).click();
    expect((await deleted).ok()).toBe(true);

    // expect: the key is gone
    await expect(listed).toHaveCount(0);
    expect(deletes).toHaveLength(1);
  });
});
