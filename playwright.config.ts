import { defineConfig } from '@playwright/test';

/**
 * Tests E2E (Phase 4) — parcours réels sur le build de production servi par
 * `vite preview`, avec Supabase intercepté au niveau réseau
 * (e2e/supabase-mock.ts) : aucun appel ne sort du navigateur.
 *
 * Deux modes de navigateur :
 *  - `npm run test:e2e` (e2e/run.mjs) : navigateur Playwright officiel si
 *    installé, sinon repli sur @sparticuz/chromium (binaire embarqué npm)
 *    via E2E_EXECUTABLE_PATH / E2E_LD_LIBRARY_PATH.
 *  - CI avec `npx playwright install chromium` : aucun override.
 */
const executablePath = process.env.E2E_EXECUTABLE_PATH;
const libraryPath = process.env.E2E_LD_LIBRARY_PATH;
/**
 * Cible distante (staging/preview) : E2E_BASE_URL=https://… npm run test:e2e
 * saute le webServer local et exécute les mêmes parcours contre la cible —
 * les interceptions Supabase restent valables quelle que soit l'origine.
 */
const remoteBaseUrl = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 2,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: remoteBaseUrl ?? 'http://localhost:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...(executablePath
      ? {
          launchOptions: {
            executablePath,
            args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
            env: {
              ...process.env,
              ...(libraryPath ? { LD_LIBRARY_PATH: libraryPath } : {}),
            },
          },
        }
      : {}),
  },
  ...(remoteBaseUrl
    ? {}
    : {
        webServer: {
          command: 'npm run build && npm run preview -- --port 4173 --strictPort',
          url: 'http://localhost:4173',
          reuseExistingServer: true,
          timeout: 240_000,
          env: {
            // Cible interceptée par e2e/supabase-mock.ts — aucune sortie réseau réelle.
            VITE_SUPABASE_URL: 'https://mock.supabase.co',
            VITE_SUPABASE_ANON_KEY: 'e2e-anon-key',
          },
        },
      }),
});
