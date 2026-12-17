// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

// spec: specs/blueprint-test-plan.md

import { test, expect, Services, BLUEPRINT_THEMES, applyBlueprintTheme } from '../../fixtures';
import { request as playwrightRequest, APIRequestContext } from '@playwright/test';
import {
  getBlueprintToken,
  createMsel,
  deleteMsel,
  updateMsel,
  getMsel,
  tempBlueprintName,
  navigateToMsel,
} from '../../test-helpers';
import { clearMselIntegrationState, setMselIntegrationState } from '../../db-helpers';

/**
 * Verifies a MSEL's Player-view association is displayed on the Config (Info) tab and
 * links to the right Player view.
 *
 * Rewritten. The previous version had two defects:
 *
 * 1. **It leaked a MSEL on every run.** It drove the UI to create one named the literal
 *    `'Test MSEL for Player Integration'` with no afterEach. The teardown purge matches
 *    the shape `tempBlueprintName()` emits, so that literal was never swept.
 * 2. **It could not fail.** The whole body was nested `if (await x.isVisible())` branches
 *    whose else-paths just `console.log`-ed — including the top-level one, so on this
 *    stack (where no "Create MSEL" button exists by that name) it fell straight through
 *    to a branch that asserted nothing at all.
 *
 * Two of its expectations turned out to describe things that do not exist / do not work.
 * Both are now stated explicitly rather than hidden behind a passing `if`:
 *
 * - **There is no "Player view selector".** Blueprint never lists Player views for the
 *   user to choose from; `grep -rn playerViewId blueprint.ui/src` finds only *display*
 *   sites. The association is minted server-side by Push Integrations
 *   (`IntegrationService.cs` ~line 299: `msel.PlayerViewId = Guid.NewGuid()`), which then
 *   creates that view in Player. The API keeps that id server-owned (blueprint.api #205), so
 *   the test writes it to the database — the same column the push path writes — and asserts
 *   how the UI renders it.
 * - **The view *name* next to the checkbox used not to render.** The UI fetched
 *   `{PlayerApiUrl}/views/{id}` from the browser, which CORS blocks: Player's API allows only
 *   its own UI's origin. Blueprint now reads the name server-side instead, via
 *   `GET /api/msels/{id}/integrations/names`, so the assertion below holds.
 */
for (const theme of BLUEPRINT_THEMES) {
    test.describe(`${theme} theme › Integration with Crucible Services`, () => {
    let token: string;
    let mselId: string;
    let playerViewId: string;
    let playerViewName: string;
    let apiContext: APIRequestContext;

    test.beforeEach(async () => {
      token = await getBlueprintToken();
      apiContext = await playwrightRequest.newContext({ ignoreHTTPSErrors: true });

      // A real Player view, so the id the UI links to resolves to something that exists.
      // The Blueprint session token carries the `player` scope (see the OIDC `scope` in
      // blueprint.ui settings.env.json), so it is accepted by the Player API.
      playerViewName = tempBlueprintName('TestBP-PlayerView');
      const viewRes = await apiContext.post(`${Services.Player.API}/api/views`, {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          name: playerViewName,
          description: 'Seeded by Blueprint player-integration test; deleted on teardown.',
          status: 'Active',
          isTemplate: false,
          createAdminTeam: true,
        },
      });
      expect(viewRes.status(), `Player view create failed: ${await viewRes.text()}`).toBe(201);
      playerViewId = (await viewRes.json()).id;

      const msel = await createMsel(token, {
        name: tempBlueprintName('TestBP-PlayerIntegration'),
        description: 'Seeded to verify the Player view association display.',
      });
      mselId = msel.id;

      // Associate the Player view as the push path leaves it: usePlayer + playerViewId. Only
      // usePlayer is on the MSEL edit request; the view id is seeded in the database.
      await updateMsel(token, mselId, { usePlayer: true });
      await setMselIntegrationState(mselId, { playerViewId });
    });

    test.afterEach(async () => {
      try {
        if (mselId) {
          // Clear the association and leave a non-Deployed status first: deleting a
          // *Deployed* MSEL queues a pull, which would try to delete the Player view out
          // from under our own cleanup below. Moving a MSEL out of Deployed is the
          // pipeline's, so this is done in the database. Logged rather than swallowed if it
          // fails — the delete below still runs either way.
          try {
            await clearMselIntegrationState(mselId);
          } catch (err) {
            console.warn(`Could not clear integrations on MSEL ${mselId} before delete: ${err}`);
          }
          await deleteMsel(token, mselId);
        }
        if (playerViewId) {
          const del = await apiContext.delete(`${Services.Player.API}/api/views/${playerViewId}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!del.ok() && del.status() !== 404) {
            console.warn(`Player view cleanup for ${playerViewId} returned ${del.status()}`);
          }
        }
      } catch (err) {
        console.warn(`Cleanup failed for MSEL ${mselId} / view ${playerViewId}: ${err}`);
      } finally {
        await apiContext.dispose();
      }
    });

    test('Player Integration - View Association', async ({ blueprintAuthenticatedPage: page }) => {
    await applyBlueprintTheme(page, theme);
      // Precondition, asserted rather than assumed: the API really holds the association.
      const seeded = await getMsel(token, mselId);
      expect(seeded.usePlayer).toBe(true);
      expect(seeded.playerViewId).toBe(playerViewId);
      expect(seeded.isTemplate).toBe(false);

      // 1. Open the MSEL's Config (Info) tab — the default tab for a MSEL.
      await navigateToMsel(page, mselId);

      // The Player integration row. Scoped by its own checkbox so this cannot silently
      // match the Gallery/CITE/Caster rows, which have identical structure.
      const playerRow = page
        .locator('.integration-row')
        .filter({ has: page.getByRole('checkbox', { name: 'Player' }) });
      await expect(playerRow).toHaveCount(1);

      // expect: Player integration is shown as enabled.
      const playerCheckbox = page.getByRole('checkbox', { name: 'Player' });
      await expect(playerCheckbox).toBeVisible();
      await expect(playerCheckbox).toBeChecked();

      // expect: the associated view is shown as associated.
      // `msel-info.component.html` renders the details under `@if (msel.usePlayer)`: first the
      // View Template field, then the View field under `@if (!msel.isTemplate && msel.playerViewId)`,
      // so all three preconditions are seeded above and the View field is deterministic.
      const details = playerRow.locator('.integration-details');
      await expect(details).toBeVisible();
      const viewField = details
        .locator('.integration-field')
        .filter({ has: page.locator('.integration-guid') });
      await expect(viewField.locator('.integration-label')).toHaveText('View:');
      await expect(viewField.locator('.integration-guid')).toHaveText(playerViewId);

      // expect: a link to open Player with this view is available and points at Player.
      // `getPlayerViewUrl()` builds `${PlayerUrl}/view/${playerViewId}`; assert the exact
      // URL rather than a bare port match so this holds under either topology.
      const playerLink = viewField.locator('a.integration-link');
      await expect(playerLink).toHaveAttribute('title', 'Open in Player');
      await expect(playerLink).toHaveAttribute(
        'href',
        `${Services.Player.UI.replace(/\/$/, '')}/view/${playerViewId}`
      );
      await expect(playerLink).toHaveAttribute('target', '_blank');

      // The integration-actions block is the other half of the contract: with a
      // playerViewId set, the header offers "Remove Integrations" and NOT
      // "Push Integrations" (the push button's `@if` requires every integration id to be
      // null). Asserting both directions proves the association drove the UI state.
      await expect(page.getByRole('button', { name: 'Remove Integrations' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Push Integrations' })).toHaveCount(0);
    });

    // This name used to be unrenderable: `msel-info.component.ts fetchIntegrationNames()` fetched
    // `{PlayerApiUrl}/views/{id}` from the browser, and Player's CORS policy allows only its own
    // UI's origin, so the response was discarded before Angular ever saw it. The component now
    // makes a single call to Blueprint's own API (`GET /api/msels/{id}/integrations/names`), which
    // resolves each name server-side with the caller's own token. This test is what proves that
    // path end to end, so a CORS regression would surface here rather than silently blanking a name.
    test('Player Integration - View Name Displayed', async ({
      blueprintAuthenticatedPage: page,
    }) => {
      await applyBlueprintTheme(page, theme);
      // `fetchIntegrationNames()` returns early unless the MSEL is Deployed, so that is a
      // real precondition for the name lookup and is seeded here. Only the pipeline sets
      // Deployed, so it is written to the database.
      await setMselIntegrationState(mselId, { status: 'Deployed' });

      await navigateToMsel(page, mselId);

      const playerRow = page
        .locator('.integration-row')
        .filter({ has: page.getByRole('checkbox', { name: 'Player' }) });

      // 2. expect: Player view name is displayed next to the Player checkbox.
      await expect(playerRow.locator('.integration-name')).toHaveText(playerViewName);
    });
    });
}