// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

// spec: specs/blueprint-test-plan.md

import { test, expect, Services } from '../../fixtures';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { getBlueprintToken, deleteMsel, tempBlueprintName } from '../../test-helpers';

/**
 * A JSON upload that is not a Blueprint MSEL is refused: the import dialog says why, and no MSEL is
 * made. Any JSON object used to deserialize into an empty, unnamed MSEL.
 */
test.describe('MSEL JSON import refusal', () => {
  let token: string;
  let filePath: string;
  let marker: string;

  /** The MSELs made from this test's file, by the description only it has. */
  async function importedMselIds(): Promise<string[]> {
    const res = await fetch(`${Services.Blueprint.API}/api/msels`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.ok, `listing MSELs failed: ${res.status}`).toBe(true);
    const msels = (await res.json()) as { id: string; description?: string | null }[];
    return msels.filter((m) => m.description === marker).map((m) => m.id);
  }

  test.beforeEach(async () => {
    token = await getBlueprintToken();
    marker = tempBlueprintName('TestBP-NotAMsel');
    filePath = path.join(os.tmpdir(), `${marker}.json`);
    // No id and no name, which is how Blueprint tells that a file isn't a MSEL.
    fs.writeFileSync(filePath, JSON.stringify({ not: 'a msel', Description: marker }));
  });

  test.afterEach(async () => {
    // a Blueprint without the check makes a MSEL from the file; leave nothing behind either way
    for (const id of await importedMselIds()) await deleteMsel(token, id);
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  });

  test('Uploading JSON that is not a MSEL says why and creates nothing', async ({
    blueprintAuthenticatedPage: page,
  }) => {
    await page.goto(`${Services.Blueprint.UI}/build`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('table').first()).toBeVisible({ timeout: 15000 });

    await page.getByRole('button', { name: /Upload a new MSEL from a file/i }).click();
    const uploadJson = page.getByRole('menuitem', { name: /Upload json file/i });
    await expect(uploadJson).toBeVisible({ timeout: 10000 });

    const fileChooserPromise = page.waitForEvent('filechooser');
    const importResponse = page.waitForResponse(
      (r) => r.url().endsWith('/api/msels/json/import') && r.request().method() === 'POST',
      { timeout: 30000 }
    );
    await uploadJson.click();
    (await fileChooserPromise).setFiles(filePath);

    const response = await importResponse;
    expect(response.status()).toBe(400);

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('alert')).toContainText('The file is not a Blueprint MSEL. Upload a file downloaded from Blueprint.');

    expect(await importedMselIds()).toEqual([]);
  });
});
