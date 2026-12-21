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
