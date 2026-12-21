#!/usr/bin/env node
/**
 * Lanceur des tests E2E (Phase 4).
 *
 * 1. Utilise le navigateur Playwright officiel s'il est installé
 *    (`npx playwright install chromium`) — cas CI / poste de développement.
 * 2. Sinon, repli sur @sparticuz/chromium : le binaire Chromium est livré
 *    DANS le paquet npm (registry.npmjs.org), ce qui permet d'exécuter les
 *    E2E même sans accès au CDN de téléchargement de Playwright. Les
 *    bibliothèques système nécessaires (NSS…) sont extraites de
 *    al2023.tar.br vers /tmp/al2023-lib/lib et passées via
 *    E2E_LD_LIBRARY_PATH (lu par playwright.config.ts).
 *
 * Usage : node e2e/run.mjs [filtres playwright…]
 *         node e2e/run.mjs auth.spec.ts -g "inscription"
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';

const require = createRequire(import.meta.url);
const LIB_DIR = '/tmp/al2023-lib/lib';
const LIB_MARKER = join(LIB_DIR, 'libnss3.so');

function ensureSparticuzLibs() {
  if (existsSync(LIB_MARKER)) return LIB_DIR;
  const packageRoot = join(dirname(require.resolve('@sparticuz/chromium')), '..');
  const archive = join(packageRoot, 'bin', 'al2023.tar.br');
  const tarPath = '/tmp/al2023.tar';
  writeFileSync(tarPath, brotliDecompressSync(readFileSync(archive)));
  mkdirSync('/tmp/al2023-lib', { recursive: true });
  execFileSync('tar', ['-xf', tarPath, '-C', '/tmp/al2023-lib']);
  if (!existsSync(LIB_MARKER)) {
    throw new Error('Extraction des bibliothèques al2023 échouée — NSS introuvable.');
  }
  return LIB_DIR;
}

async function resolveBrowser() {
  // 1) navigateur Playwright officiel
  try {
    const { chromium } = require('playwright-core');
    const official = chromium.executablePath();
    if (official && existsSync(official)) return { mode: 'playwright' };
  } catch {
    // repli sparticuz ci-dessous
  }
  // 2) @sparticuz/chromium (binaire embarqué dans le paquet npm)
  const { default: sparticuz } = await import('@sparticuz/chromium');
  const executablePath = await sparticuz.executablePath();
  if (!existsSync(executablePath)) {
    throw new Error(`Binaire Chromium introuvable : ${executablePath}`);
  }
  return { mode: 'sparticuz', executablePath, libraryPath: ensureSparticuzLibs() };
}

const browser = await resolveBrowser();
const env = { ...process.env };
if (browser.mode === 'sparticuz') {
  env.E2E_EXECUTABLE_PATH = browser.executablePath;
  env.E2E_LD_LIBRARY_PATH = browser.libraryPath;
  console.log(`[e2e] navigateur : @sparticuz/chromium (${browser.executablePath})`);
} else {
  console.log('[e2e] navigateur : Playwright officiel');
}

const child = spawn('npx', ['playwright', 'test', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env,
});
child.on('exit', (code) => process.exit(code ?? 1));
