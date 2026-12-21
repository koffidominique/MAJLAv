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
