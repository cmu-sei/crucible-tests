// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

// spec: caster/caster-test-plan.md
// seed: seed.spec.ts

import fs from 'fs';
import path from 'path';
import { Page } from '@playwright/test';
import {
  test,
  expect,
  CASTER_THEMES,
  setCasterTheme,
  openCasterDirectory,
  seedCasterSharedProjectPageFree,
  casterSharedProjectName,
  seedCasterDirectoryPageFree,
  seedCasterWorkspacePageFree,
  deleteCasterProjectPageFree,
  deleteCasterWorkspacePageFree,
} from '../../fixtures';

// The topology Caster reads from a plan of the Proxmox network, router and
// machine modules: 9 VMs on 4 vnets. Served in place of the API's answer so
// the view can be checked without running Terraform.
const proxmoxTopology = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'data', 'topology-proxmox.json'), 'utf8')
);

const emptyTopology = {
  workspaceId: proxmoxTopology.workspaceId,
  runId: null,
  createdAt: null,
  isDestroy: false,
  nodes: [],
  edges: [],
};

/** The topology once the plan's run is over: read from the state, so nothing has an action. */
function appliedTopology(notCreated: string[] = []) {
  return {
    ...proxmoxTopology,
    source: 'State',
    nodes: proxmoxTopology.nodes.map((n: any) => ({
      ...n,
      action: null,
      notCreated: notCreated.includes(n.id),
    })),
  };
}

/** Serve the workspace one run, the plan's, with this status. */
async function routePlanRun(page: Page, status: string) {
  await page.route('**/api/workspaces/*/runs*', (route) => {
    const workspaceId = new URL(route.request().url()).pathname.split('/')[3];
    return route.fulfill({
      json: [
        {
          id: proxmoxTopology.runId,
          workspaceId,
          isDestroy: false,
          status,
          createdAt: proxmoxTopology.createdAt,
        },
      ],
    });
  });
}

/** Where a node is drawn, in page coordinates, read from the cytoscape instance on the container. */
async function nodePosition(page: Page, id: string): Promise<{ x: number; y: number }> {
  return page.locator('cas-workspace-topology .graph').evaluate((container: any, nodeId) => {
    const cy = container._cyreg.cy;
    const p = cy.getElementById(nodeId).renderedPosition();
    const box = container.getBoundingClientRect();
    return { x: box.left + p.x, y: box.top + p.y };
  }, id);
}

test.describe('Workspaces Management › View Workspace Topology', () => {
  let projectId: string;
  let directoryId: string;
  const directoryName = 'Topology_Dir';
  let workspaceId: string | null = null;

  test.beforeAll(async ({}, workerInfo) => {
    projectId = await seedCasterSharedProjectPageFree(casterSharedProjectName('view-workspace-topology', workerInfo));
    directoryId = await seedCasterDirectoryPageFree(projectId, directoryName);
  });

  test.beforeEach(() => {
    workspaceId = null;
  });

  test.afterEach(async () => {
    if (workspaceId) {
      await deleteCasterWorkspacePageFree(workspaceId);
    }
  });

  test.afterAll(async () => {
    await deleteCasterProjectPageFree(projectId);
  });

  /** The tooltip with exactly this text: on WebKit the one from the last click can still be closing. */
  const tooltip = (page: Page, text: string) =>
    page.locator('mat-tooltip-component').filter({ has: page.getByText(text, { exact: true }) });

  for (const theme of CASTER_THEMES) {
    test.describe(`${theme} theme`, () => {

      test('View Workspace Topology', async ({ casterAuthenticatedPage: page }, testInfo) => {
        await setCasterTheme(page, theme);

        const workspaceName = `Topology_WS_${theme}_${testInfo.repeatEachIndex}`;
        workspaceId = await seedCasterWorkspacePageFree(directoryId, workspaceName);

        await page.route('**/api/workspaces/*/topology', (route) => route.fulfill({ json: proxmoxTopology }));

        await openCasterDirectory(page, projectId, directoryName);
        await page.getByRole('button', { name: 'WORKSPACES' }).click();
        await page.getByText(workspaceName, { exact: true }).click();

        // 1. Switch to the Topology View
        await page.getByRole('radio', { name: 'topology' }).click();
        const view = page.locator('cas-workspace-topology');

        // expect: the plan the topology came from, a legend, and a drawn graph
        await expect(view.getByText('Plan from 2026-10-13')).toBeVisible({ timeout: 10000 });
        await expect(view.locator('.legend')).toContainText('create');
        await expect(view.locator('.graph canvas').first()).toBeVisible();

        // expect: the legend explains itself
        await view.locator('.legend-item', { hasText: 'replace' }).hover();
        await expect(tooltip(page, 'Applying this plan destroys it and builds it again')).toBeVisible();

        // 2. Click the router
        const router = 'module.fw_edge.proxmox_virtual_environment_vm.vm';
        await expect
          .poll(() => view.locator('.graph').evaluate((c: any) => c._cyreg?.cy?.nodes().length ?? 0))
          .toBeGreaterThan(0);
        const { x, y } = await nodePosition(page, router);
        await page.mouse.click(x, y);

        // expect: its address, size and one row per NIC, in order
        const details = view.locator('.details');
        await expect(details.locator('.details-title')).toHaveText('fw-edge-demo');
        await expect(details.locator('.details-address')).toHaveText(router);
        await expect(details).toContainText('memory_mb');
        await expect(details.locator('tr', { hasText: 'nic0' })).toContainText('demo-outside');
        await expect(details.locator('tr', { hasText: 'nic3' })).toContainText('demo-mgmt');

        // expect: the graph fits the tab, so the tab has nothing to scroll
        const tabBody = page.locator('.mat-mdc-tab-body-active .mat-mdc-tab-body-content');
        expect(await tabBody.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);

        // 3. Go full screen
        // Away from the view toggle, whose tooltip covers the button.
        await page.mouse.move(x, y + 100);
        await view.getByRole('button', { name: 'Full screen' }).click();

        // expect: the topology fills the screen, and its tooltips still show
        await expect.poll(() => page.evaluate(() => document.fullscreenElement?.className)).toBe('topology');
        await view.locator('.legend-item', { hasText: 'external' }).hover();
        await expect(tooltip(page, 'A network this workspace connects machines to but does not create')).toBeVisible();

        // 4. Leave full screen
        await view.getByRole('button', { name: 'Exit full screen' }).click();
        await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
        await expect(view.getByRole('button', { name: 'Full screen' })).toBeVisible();
    });

    test('View Workspace Topology After Apply', async ({ casterAuthenticatedPage: page }, testInfo) => {
      await setCasterTheme(page, theme);

      const workspaceName = `Applied_Topology_WS_${theme}_${testInfo.repeatEachIndex}`;
      workspaceId = await seedCasterWorkspacePageFree(directoryId, workspaceName);

      // The plan's run, already applied: its "create" outlines no longer describe anything.
      await routePlanRun(page, 'Applied');
      await page.route('**/api/workspaces/*/topology', (route) => route.fulfill({ json: appliedTopology() }));

      await openCasterDirectory(page, projectId, directoryName);
      await page.getByRole('button', { name: 'WORKSPACES' }).click();
      await page.getByText(workspaceName, { exact: true }).click();
      await page.getByRole('radio', { name: 'topology' }).click();
      const view = page.locator('cas-workspace-topology');

      // expect: the plan's outcome in place of its changes
      await expect(view.getByText('Plan from 2026-10-13 17:00 · Applied')).toBeVisible({ timeout: 10000 });
      await expect(view.locator('.legend')).toHaveText('external');
      await expect
        .poll(() =>
          view.locator('.graph').evaluate((c: any) => c._cyreg?.cy?.nodes('[action != ""][kind]').length ?? -1)
        )
        .toBe(0);
    });

    test('View Workspace Topology After Failed Apply', async ({ casterAuthenticatedPage: page }, testInfo) => {
      await setCasterTheme(page, theme);

      const workspaceName = `Failed_Topology_WS_${theme}_${testInfo.repeatEachIndex}`;
      workspaceId = await seedCasterWorkspacePageFree(directoryId, workspaceName);

      // The apply failed before building the router and the web server.
      const router = 'module.fw_edge.proxmox_virtual_environment_vm.vm';
      const web = 'module.host["web"].proxmox_virtual_environment_vm.vm';
      await routePlanRun(page, 'Failed');
      await page.route('**/api/workspaces/*/topology', (route) =>
        route.fulfill({ json: appliedTopology([router, web]) })
      );

      await openCasterDirectory(page, projectId, directoryName);
      await page.getByRole('button', { name: 'WORKSPACES' }).click();
      await page.getByText(workspaceName, { exact: true }).click();
      await page.getByRole('radio', { name: 'topology' }).click();
      const view = page.locator('cas-workspace-topology');

      // expect: the outcome, and a legend entry for what is missing
      await expect(view.getByText('Plan from 2026-10-13 17:00 · Failed')).toBeVisible({ timeout: 10000 });
      await expect(view.locator('.legend')).toContainText('not created');
      await view.locator('.legend-item', { hasText: 'not created' }).hover();
      await expect(tooltip(page, 'The plan creates it, but the apply failed before it did')).toBeVisible();
      await expect
        .poll(() => view.locator('.graph').evaluate((c: any) => c._cyreg?.cy?.nodes('[?notCreated]').length ?? -1))
        .toBe(2);

      // 1. Click the router
      const { x, y } = await nodePosition(page, router);
      await page.mouse.click(x, y);

      // expect: it says why it is drawn that way
      const details = view.locator('.details');
      await expect(details.locator('.details-title')).toHaveText('fw-edge-demo');
      await expect(details.locator('tr', { hasText: 'Status' })).toContainText(
        'Not created: the apply failed before it got to it'
      );
    });

    test('Export Workspace Topology', async ({ casterAuthenticatedPage: page }, testInfo) => {
      await setCasterTheme(page, theme);

      const workspaceName = `Export_Topology_WS_${theme}_${testInfo.repeatEachIndex}`;
      workspaceId = await seedCasterWorkspacePageFree(directoryId, workspaceName);

      await page.route('**/api/workspaces/*/topology', (route) => route.fulfill({ json: proxmoxTopology }));

      await openCasterDirectory(page, projectId, directoryName);
      await page.getByRole('button', { name: 'WORKSPACES' }).click();
      await page.getByText(workspaceName, { exact: true }).click();
      await page.getByRole('radio', { name: 'topology' }).click();
      const view = page.locator('cas-workspace-topology');
      await expect(view.locator('.graph canvas').first()).toBeVisible({ timeout: 10000 });

      // 1. Download the image: the button opens a format menu (PNG or SVG)
      await view.getByRole('button', { name: 'Download image' }).click();
      const downloadPromise = page.waitForEvent('download');
      await page.getByRole('menuitem', { name: 'PNG image' }).click();
      const download = await downloadPromise;

      // expect: a PNG named for the workspace
      expect(download.suggestedFilename()).toBe(`${workspaceName}-topology.png`);
      const png = fs.readFileSync(await download.path());
      expect(png.subarray(1, 4).toString()).toBe('PNG');

      // 2. Copy the image
      if (testInfo.project.name === 'chromium') {
        await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      }
      await view.getByRole('button', { name: 'Copy image' }).click();

      // expect: confirmation, and a PNG on the clipboard
      await expect(page.getByText('Copied to clipboard')).toBeVisible();
      if (testInfo.project.name === 'chromium') {
        const types = await page.evaluate(async () => (await navigator.clipboard.read()).flatMap((i) => i.types));
        expect(types).toContain('image/png');
      }

      // 3. Print
      // Stub print so no dialog opens, and record what was on the page for it.
      await page.evaluate(() => {
        window.print = () => {
          (window as any).printed = {
            src: document.querySelector<HTMLImageElement>('body > img.cas-topology-print')?.src,
            title: document.title,
          };
          window.dispatchEvent(new Event('afterprint'));
        };
      });
      await view.getByRole('button', { name: 'Print' }).click();

      // expect: the graph, as an image named for the workspace, sent to print
      await expect.poll(() => page.evaluate(() => (window as any).printed?.src?.slice(0, 22))).toBe(
        'data:image/png;base64,'
      );
      expect(await page.evaluate(() => (window as any).printed.title)).toBe(`${workspaceName}-topology`);

      // expect: the page put back afterwards
      await expect(page.locator('img.cas-topology-print')).toHaveCount(0);
      await expect(page).not.toHaveTitle(`${workspaceName}-topology`);
    });

    test('View Workspace Topology Before Any Plan', async ({ casterAuthenticatedPage: page }, testInfo) => {
      await setCasterTheme(page, theme);

      const workspaceName = `Empty_Topology_WS_${theme}_${testInfo.repeatEachIndex}`;
      workspaceId = await seedCasterWorkspacePageFree(directoryId, workspaceName);

      await page.route('**/api/workspaces/*/topology', (route) => route.fulfill({ json: emptyTopology }));

      await openCasterDirectory(page, projectId, directoryName);
      await page.getByRole('button', { name: 'WORKSPACES' }).click();
      await page.getByText(workspaceName, { exact: true }).click();

      await page.getByRole('radio', { name: 'topology' }).click();

      await expect(page.getByText('Run a plan to see the topology.')).toBeVisible({ timeout: 10000 });
      await expect(page.locator('cas-workspace-topology .legend')).toHaveCount(0);
    });
  });
  }
});
