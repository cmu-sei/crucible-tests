// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

import type { Locator, Page } from '@playwright/test';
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

export const BLANK_MACHINE: MockModule = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'blank-machine',
  path: 'crucible-modules/blank-machine',
  description: 'An empty virtual machine',
  latestVersion: 'v1.0.0',
  missingSince: null,
  inSource: true,
};

export const ROUTER_GATEWAY: MockModule = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'router-gateway',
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
  name: 'web-server',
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
    (route) => route.fulfill({ json: catalog.modules })
  );
  await page.route(
    (url) => url.pathname.endsWith('/api/modules/sources'),
    (route) => route.fulfill({ json: catalog.sources })
  );
}

export async function openModulesPage(page: Page): Promise<void> {
  await page.goto(Services.Caster.UI + '/admin?section=Modules');
}

/** A source's own row in the sources table, open or closed. */
export function sourceRow(page: Page, name: string): Locator {
  return page.getByRole('row').filter({
    has: page.getByRole('button', { name: new RegExp(`^(Show|Hide) details for ${name}$`) }),
  });
}

/** A Module's row, under whichever source is open. */
export function moduleRow(page: Page, name: string): Locator {
  return page.locator('cas-source-modules').getByRole('row').filter({ hasText: name });
}
