import { test, expect } from '@playwright/test';
import {
  DEFAULT_USER,
  STATION_ID,
  loginAs,
  mockSupabase,
  profileRow,
  stationRow,
} from './supabase-mock';

/**
 * Parcours propriétaire (Phase 4) : connexion d'un propriétaire avec station,
 * rendu du tableau de bord, navigation vers l'onglet Tickets.
 */

function ownerTables(): Record<string, Record<string, unknown>[]> {
  return {
    profiles: [profileRow(DEFAULT_USER, true)],
    stations: [stationRow(DEFAULT_USER.id)],
    bays: [
      {
        id: '44444444-4444-4444-8444-444444444444',
        station_id: STATION_ID,
        number: 1,
        name: 'Baie 1',
        type: 'standard',
        status: 'available',
        current_ticket_id: null,
        assigned_washer_ids: [],
        started_at: null,
        estimated_minutes: 25,
        updated_at: null,
      },
    ],
    washers: [],
    wash_tickets: [],
    inventory_items: [],
    fleet_clients: [],
    daily_tasks: [],
    subscription_requests: [],
    support_tickets: [],
    support_messages: [],
    cash_sessions: [],
    expenses: [],
    payroll_entries: [],
    manager_invites: [],
    payment_intents: [],
    fleet_accounts: [],
    fleet_invoices: [],
    audit_entries: [],
  };
}

test('propriétaire : tableau de bord puis onglet Tickets', async ({ page }) => {
  await mockSupabase(page, { tables: ownerTables() });
  await page.goto('/#/login');
  await loginAs(page);

  // Tableau de bord : en-tête de station + sections.
  await expect(page.getByRole('heading', { name: 'Station E2E', level: 1 })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText('Cocody, Abidjan')).toBeVisible();

  // Navigation vers l'onglet Tickets.
  await page.getByRole('button', { name: 'Tickets', exact: true }).click();
  await expect(page).toHaveURL(/#\/app\/tickets/);
  await expect(page.getByText('Aucun ticket trouvé')).toBeVisible({ timeout: 15_000 });

  // Retour au tableau de bord.
  await page.getByRole('button', { name: 'Tableau de bord', exact: true }).click();
  await expect(page).toHaveURL(/#\/app\/dashboard/);
  await expect(page.getByRole('heading', { name: 'Station E2E', level: 1 })).toBeVisible();
});

test('propriétaire : la confirmation de suppression est accessible et annulable', async ({ page }) => {
  await mockSupabase(page, { tables: ownerTables() });
  await page.goto('/#/login');
  await loginAs(page);
  await expect(page.getByRole('heading', { name: 'Station E2E', level: 1 })).toBeVisible({ timeout: 20_000 });

  await page.getByRole('button', { name: 'Baies', exact: true }).click();
  await expect(page).toHaveURL(/#\/app\/bays/);
  await page.getByRole('button', { name: 'Supprimer la baie Baie 1' }).click();

  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Supprimer cette baie ?' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Annuler' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Baie 1', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Supprimer la baie Baie 1' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer la baie' }).click();
  await expect(page.getByText('Baie 1', { exact: true })).toHaveCount(0);
});

test('propriétaire : choisit et enregistre une couleur d’accentuation', async ({ page }) => {
  await mockSupabase(page, { tables: ownerTables() });
  await page.goto('/#/login');
  await loginAs(page);
  await expect(page.getByRole('heading', { name: 'Station E2E', level: 1 })).toBeVisible({ timeout: 20_000 });

  await page.getByRole('button', { name: 'Paramètres', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Couleur d’accentuation' })).toBeVisible();
  const accentChoice = page.getByRole('button', { name: 'Corail' });
  await accentChoice.click();
  await expect(accentChoice).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Enregistrer la couleur' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Identité et personnalisation enregistrées.' })).toBeVisible();

  const customColorInput = page.getByLabel('Choisir une couleur personnalisée');
  await customColorInput.evaluate((element) => {
    const input = element as HTMLInputElement;
    const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    valueSetter?.call(input, '#12ab34');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.getByText('#12ab34', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Enregistrer la couleur' }).click();

  const savedBranding = await page.evaluate((key) => localStorage.getItem(key), `lavepro_branding_${STATION_ID}`);
  expect(JSON.parse(savedBranding ?? '{}').accentColor).toBe('#12ab34');
});

test('propriétaire : la caisse journalière s’ouvre sans erreur', async ({ page }) => {
  await mockSupabase(page, { tables: ownerTables() });
  await page.goto('/#/login');
  await loginAs(page);

  await expect(page.getByRole('heading', { name: 'Station E2E', level: 1 })).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole('button', { name: 'Caisse journalière', exact: true }).click();
  await expect(page).toHaveURL(/#\/app\/cash/);
  // Pas d'écran d'erreur applicatif.
  await expect(page.getByText('Impossible de charger les données Supabase.')).toHaveCount(0);
});
