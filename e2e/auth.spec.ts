import { test, expect } from '@playwright/test';
import { loginAs, mockSupabase, profileRow, DEFAULT_USER } from './supabase-mock';

/**
 * Parcours auth (Phase 4) : rendu de l'écran, changement de mode,
 * échec de connexion, connexion réussie vers l'assistant d'onboarding.
 */

test("l'écran de connexion affiche le formulaire", async ({ page }) => {
  await mockSupabase(page);
  await page.goto('/#/login');

  await expect(page.getByRole('heading', { name: 'Connexion à votre station' })).toBeVisible();
  await expect(page.getByPlaceholder('ex. seydou@etoilelavage.ci')).toBeVisible();
  await expect(page.getByPlaceholder('Votre mot de passe')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Se connecter', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Créer un compte' })).toBeVisible();
});

test("bascule vers l'inscription", async ({ page }) => {
  await mockSupabase(page);
  await page.goto('/#/login');

  await page.getByRole('button', { name: 'Créer un compte' }).click();
  await expect(page.getByRole('heading', { name: 'Inscription en 1 minute' })).toBeVisible();
  // Le bouton d'en-tête bascule en mode « Se connecter » (le formulaire
  // d'inscription a aussi un submit : on cible la bannière pour éviter l'ambiguïté).
  await expect(
    page.getByRole('banner').getByRole('button', { name: 'Se connecter' }),
  ).toBeVisible();
});

test('les offres payantes sont grisées sur les pages de connexion et d’inscription', async ({ page }) => {
  await mockSupabase(page);

  for (const route of ['login', 'register']) {
    await page.goto(`/#/${route}`);
    const plans = page.locator('#plans');
    await expect(plans.getByRole('button', { name: 'Choisir Gratuit (Essai)' })).toBeEnabled();
    await expect(plans.getByRole('button', { name: 'Starter : indisponible à l’inscription' })).toBeDisabled();
    await expect(plans.getByRole('button', { name: 'Professionnel : indisponible à l’inscription' })).toBeDisabled();
    await expect(plans.getByRole('heading', { name: 'Starter' }).locator('xpath=../..')).toHaveCSS('filter', 'grayscale(1)');
    await expect(plans.getByRole('heading', { name: 'Professionnel' }).locator('xpath=../..')).toHaveCSS('opacity', '0.8');
  }

  await page.goto('/#/login');
  await page.locator('#plans').getByRole('button', { name: 'Choisir Gratuit (Essai)' }).click();
  await expect(page.getByRole('heading', { name: 'Inscription en 1 minute' })).toBeVisible();

  const selector = page.getByRole('group', { name: 'Formule souhaitée' });
  await expect(selector.getByRole('button', { name: 'Gratuit (Essai)', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(selector.getByRole('button', { name: 'Starter : indisponible à l’inscription' })).toBeDisabled();
  await expect(selector.getByRole('button', { name: 'Professionnel : indisponible à l’inscription' })).toBeDisabled();
});

test('les liens payants d’inscription sélectionnent uniquement le gratuit', async ({ page }) => {
  await mockSupabase(page);

  for (const plan of ['starter', 'pro']) {
    await page.goto(`/#/register?plan=${plan}`);
    const selector = page.getByRole('group', { name: 'Formule souhaitée' });
    await expect(selector.getByRole('button', { name: 'Gratuit (Essai)', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(selector.getByRole('button', { name: 'Starter : indisponible à l’inscription' })).toHaveAttribute('aria-pressed', 'false');
    await expect(selector.getByRole('button', { name: 'Professionnel : indisponible à l’inscription' })).toHaveAttribute('aria-pressed', 'false');
  }
});

test('l’inscription envoie uniquement le plan gratuit', async ({ page }) => {
  await mockSupabase(page);
  await page.goto('/#/register?plan=pro');
  await page.getByPlaceholder('Ex. Kouamé Olivier').fill('Awa Koffi');
  await page.getByPlaceholder('+225 07 00 00 00 00').fill('+225 07 12 34 56 78');
  await page.getByPlaceholder('contact@station.ci').fill('awa@example.ci');
  await page.getByPlaceholder('Min. 6 caractères').fill('secret123');
  await page.getByPlaceholder('Répéter le mot de passe').fill('secret123');

  const signup = page.waitForRequest((request) => request.url().includes('/auth/v1/signup'));
  await page.getByRole('button', { name: 'Créer mon compte & configurer' }).click();
  expect((await signup).postDataJSON().data.requested_plan).toBe('free_trial');
});

test('connexion invalide affiche une erreur', async ({ page }) => {
  await mockSupabase(page, { loginFails: true });
  await page.goto('/#/login');

  await loginAs(page);
  await expect(page.getByText('Adresse e-mail ou mot de passe incorrect')).toBeVisible();
  // Reste sur l'écran de connexion.
  await expect(page.getByRole('heading', { name: 'Connexion à votre station' })).toBeVisible();
});

test("connexion réussie → assistant d'onboarding (nouveau propriétaire)", async ({ page }) => {
  await mockSupabase(page, {
    tables: {
      // Profil owner sans onboarding et sans station : garde → assistant.
      profiles: [profileRow(DEFAULT_USER, false)],
      stations: [],
    },
  });
  await page.goto('/#/login');
  await loginAs(page);

  await expect(page.getByPlaceholder('Ex. Prestige Auto Angré')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Continuer' })).toBeVisible();
});
