// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

// spec: topomojo/topomojo-test-plan.md
// seed: tests/seed.spec.ts

import { test, expect } from '../../fixtures';
import {
  createWorkspace,
  deleteWorkspace,
  getTopoMojoAdminToken,
  resolveTopoApiBase,
} from '../../../topomojo-helpers';

// API-only: ISOs live in the hypervisor's ISO store under the owning workspace's id, so what
// matters is whether the admin ISO list still has an entry for the workspace once it is gone.
test.describe('Workspace Editor', () => {
  let token: string;
  let workspaceId: string | null = null;

  test.beforeEach(async () => {
    token = await getTopoMojoAdminToken();
  });

  test.afterEach(async () => {
    if (workspaceId) {
      // Tolerates the 404 when the test already deleted it.
      await deleteWorkspace(token, workspaceId);
      workspaceId = null;
    }
  });

  test('Workspace Editor - Delete Workspace Removes ISOs', async ({ request }) => {
    const api = await resolveTopoApiBase();
    const headers = { Authorization: `Bearer ${token}` };

    const isoNames = async (url: string): Promise<string[]> => {
      const res = await request.get(url, { headers });
      expect(res.status()).toBe(200);
      return ((await res.json()).iso ?? []) as string[];
    };

    // 1. Create a workspace and upload an ISO to it
    const workspace = await createWorkspace(token, {
      name: `TestWorkspace-Isos-${Date.now()}`,
      audience: null,
    });
    workspaceId = workspace.id;

    const content = Buffer.from('not a real iso, just bytes for the store');
    const fileName = `delete-test-${Date.now()}.iso`;

    // The upload handler reads the form fields in order, so they come before the file.
    const upload = await request.post(`${api}/api/file/upload`, {
      headers,
      multipart: {
        'group-key': workspaceId,
        size: String(content.length),
        file: { name: fileName, mimeType: 'application/x-iso9660-image', buffer: content },
      },
    });

    // Not every hypervisor profile the dev stack can run accepts ISO uploads.
    test.skip(!upload.ok(), `ISO upload is not supported here (${upload.status()})`);

    // expect: The ISO is listed for the workspace and in the admin list
    const entry = `${workspaceId}/${fileName}`;
    await expect.poll(() => isoNames(`${api}/api/workspace/${workspaceId}/isos`)).toContain(entry);
    expect(await isoNames(`${api}/api/admin/isos`)).toContain(entry);

    // 2. Delete the workspace
    const deleted = await request.delete(`${api}/api/workspace/${workspaceId}`, { headers });
    expect(deleted.status()).toBe(200);

    // expect: No ISO is left under the workspace's id
    const left = (await isoNames(`${api}/api/admin/isos`)).filter(n => n.startsWith(`${workspaceId}/`));
    expect(left).toEqual([]);
  });
});
