// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

import type { Locator, Page, Response } from '@playwright/test';
import { Services } from '../../fixtures';

/** The parts of a module source (`GET /api/modules/sources`) the Modules page shows. */
export interface MockSource {
  name: string;
  provider: 'git' | 'gitlab';
  description?: string;
  url?: string;
  lastSuccess: string | null;
  error: string | null;
}

/** The parts of a Module (`GET /api/modules`) the Modules page shows. */
export interface MockModule {
  id: string;
  name: string;
  path: string;
  description: string | null;
  latestVersion: string | null;
  missingSince: string | null;
  inSource: boolean;
}

export const GIT_SOURCE: MockSource = {
  name: 'crucible-modules',
  provider: 'git',
  description: 'Shared Crucible Modules',
  url: 'https://git.example.com/crucible-modules.git',
  lastSuccess: '2026-10-14T13:00:00Z',
  error: null,
};

export const BROKEN_SOURCE: MockSource = {
  name: 'broken-source',
  provider: 'git',
  lastSuccess: '2026-10-14T12:00:00Z',
  error: 'fatal: repository not found',
};

export const GITLAB_SOURCE: MockSource = {
  name: 'legacy-gitlab',
  provider: 'gitlab',
  lastSuccess: '2026-10-14T13:00:00Z',
  error: null,
};

// Names differ from paths, so a check on one cannot pass on the other.
export const BLANK_MACHINE: MockModule = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Blank Machine',
  path: 'crucible-modules/blank-machine',
  description: 'An empty virtual machine',
  latestVersion: 'v1.0.0',
  missingSince: null,
  inSource: true,
};

export const ROUTER_GATEWAY: MockModule = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Router Gateway',
  path: 'crucible-modules/router-gateway',
  description: 'A router between two networks',
  latestVersion: null,
  missingSince: null,
  inSource: true,
};

/** Read from the broken source before its last sync failed. */
export const BROKEN_SOURCE_MODULE: MockModule = {
  ...BLANK_MACHINE,
  id: '33333333-3333-4333-8333-333333333333',
  name: 'Web Server',
  path: 'broken-source/web-server',
};

/**
 * Answer the Modules page's two reads from `catalog`, so its specs need no git
 * server. A target may serve the API under a path prefix. Change `catalog` during a test to change what the next read returns.
 */
export async function mockModuleCatalog(
  page: Page,
  catalog: { sources: MockSource[]; modules: MockModule[] }
): Promise<void> {
  await page.route(
    (url) => url.pathname.endsWith('/api/modules'),
    (route) => {
      // The API only fills latestVersion in when asked to.
      const { searchParams } = new URL(route.request().url());
      const withLatest = [...searchParams].some(([k, v]) => k.toLowerCase() === 'includelatestversion' && v === 'true');
      return route.fulfill({
        json: withLatest ? catalog.modules : catalog.modules.map((m) => ({ ...m, latestVersion: null })),
      });
    }
  );
  await page.route(
    (url) => url.pathname.endsWith('/api/modules/sources'),
    (route) => route.fulfill({ json: catalog.sources })
  );
}

/**
 * Open the page and wait for its last read, the sources, which it only asks for
 * once the Modules have loaded or failed. Before that answer the page already
 * says that no sources are configured, so a check made earlier proves nothing.
 */
export async function openModulesPage(page: Page): Promise<{ modules: Response; sources: Response }> {
  const answer = (path: string) => page.waitForResponse((r) => new URL(r.url()).pathname.endsWith(path));
  const reads = Promise.all([answer('/api/modules'), answer('/api/modules/sources')]);
  await page.goto(Services.Caster.UI + '/admin?section=Modules');
  const [modules, sources] = await reads;
  return { modules, sources };
}

/** A source's own row in the sources table, open or closed. */
export function sourceRow(page: Page, name: string): Locator {
  return page.getByRole('row').filter({
    has: page
      .getByRole('button', { name: `Show details for ${name}`, exact: true })
      .or(page.getByRole('button', { name: `Hide details for ${name}`, exact: true })),
  });
}

/** A Module's row, under whichever source is open. */
export function moduleRow(page: Page, name: string): Locator {
  return page
    .locator('cas-source-modules')
    .getByRole('row')
    .filter({ has: page.locator('.mat-column-name', { hasText: name }) });
}
