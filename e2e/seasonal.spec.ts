import { test, expect } from '@playwright/test';
import { mockSupabase, profileRow, type E2EUser } from './supabase-mock';

const SUPER_ADMIN: E2EUser = {
  id: '77777777-7777-4777-8777-777777777777',
  email: 'admin@seasonal-e2e.ci',
  fullName: 'SuperAdmin E2E',
};

function seasonalTables() {
  return {
    profiles: [{ ...profileRow(SUPER_ADMIN, true), role: 'super_admin' }],
    seasonal_experience_settings: [{ singleton: true, global_enabled: true, suspended_until: null }],
    seasonal_campaigns: [{
      id: '88888888-8888-4888-8888-888888888888',
      slug: 'christmas-e2e',
      name: 'Noël E2E',
      event_type: 'christmas',
      description: 'Campagne de validation E2E',
      enabled: true,
      status: 'scheduled',
      start_at: new Date(Date.now() - 60_000).toISOString(),
      end_at: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
      timezone: 'Africa/Abidjan',
      priority: 100,
      animation_preset: 'christmas-premium',
      intensity: 'balanced',
      target_surfaces: ['client', 'professional'],
      device_targets: ['desktop', 'tablet', 'mobile'],
      settings: {
        welcomeMessage: 'Joyeux Noël E2E',
        welcomeDurationSeconds: 9,
        snowEnabled: true,
        lightsEnabled: true,
        fireworksEnabled: false,
        confettiEnabled: false,
        particleCount: 12,
        fallSpeed: 1,
        newYearSequence: {
          enabled: false,
          startAt: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
          durationSeconds: 12,
          oncePerSession: true,
        },
      },
    }],
  };
}

test('SuperAdmin : ouvre le tableau de bord saisonnier et prévisualise sans publier', async ({ page }) => {
  await mockSupabase(page, { user: SUPER_ADMIN, tables: seasonalTables() });
  await page.goto('/#/webmaster/seasonal');

  await page.getByPlaceholder('Votre adresse e-mail').fill(SUPER_ADMIN.email);
  await page.locator('input[type="password"]').fill('mot-de-passe-e2e');
  await page.getByRole('button', { name: 'Entrer dans la console' }).click();

  await expect(page.getByRole('heading', { name: 'Animations événementielles' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Moteur global')).toBeVisible();
  await expect(page.getByRole('article').getByRole('heading', { name: 'Noël E2E', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Aperçu', exact: true }).click();
  await expect(page.getByText('Aperçu : Noël E2E · balanced')).toBeVisible();
  await expect(page.getByText('Joyeux Noël E2E')).toBeVisible();
});
