import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getInitialTheme } from '../src/store/app/uiStore';

const readSource = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

function withThemeEnvironment(
  options: { stored?: string | null; dark?: boolean; contrast?: boolean },
  run: () => void,
): void {
  const values = new Map<string, string>();
  if (options.stored !== undefined && options.stored !== null) values.set('lavepro_theme', options.stored);
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
        removeItem: (key: string) => values.delete(key),
      },
      matchMedia: (query: string) => ({
        matches: query.includes('prefers-color-scheme: dark')
          ? Boolean(options.dark)
          : query.includes('prefers-contrast: more')
            ? Boolean(options.contrast)
            : false,
      }),
    },
  });
  try {
    run();
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
}

function walkSrc(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? walkSrc(path) : [path];
  });
}

test('le thème contraste élevé est persisté et restauré', () => {
  withThemeEnvironment({ stored: 'contrast' }, () => {
    assert.equal(getInitialTheme(), 'contrast');
  });
});

test('le thème sombre ou clair choisi reste prioritaire', () => {
  withThemeEnvironment({ stored: 'dark', dark: false }, () => {
    assert.equal(getInitialTheme(), 'dark');
  });
  withThemeEnvironment({ stored: 'light', dark: true }, () => {
    assert.equal(getInitialTheme(), 'light');
  });
});

test('sans choix local, la préférence système est respectée', () => {
  withThemeEnvironment({ stored: null, dark: true }, () => {
    assert.equal(getInitialTheme(), 'dark');
  });
  withThemeEnvironment({ stored: null, dark: false }, () => {
    assert.equal(getInitialTheme(), 'light');
  });
});

test('une valeur de thème invalide retombe sur le système', () => {
  withThemeEnvironment({ stored: 'neon', dark: true }, () => {
    assert.equal(getInitialTheme(), 'dark');
  });
});

test('le thème contraste est câblé dans le toggle, l’HTML et le CSS', () => {
  const types = readSource('src/store/app/types.ts');
  const toggle = readSource('src/components/ThemeToggle.tsx');
  const html = readSource('index.html');
  const css = readSource('src/index.css');

  assert.match(types, /'contrast'/);
  assert.match(toggle, /Contrast/);
  assert.match(toggle, /theme === 'dark' \? 'contrast' : 'light'/);
  assert.match(html, /saved === 'dark' \|\| saved === 'light' \|\| saved === 'contrast'/);
  assert.match(css, /html\[data-theme="contrast"\]/);
  assert.match(css, /font-size: 100%/);
  assert.match(css, /text-size-adjust: 100%/);
  assert.match(css, /font-size: inherit/);
  assert.match(css, /:focus-visible/);
});

test('les tailles de texte utilisateur ne sont plus fixées en pixel', () => {
  const pixelText = /text-\[\d+px\]/;
  const offenders = walkSrc(join(process.cwd(), 'src'))
    .filter((path) => /\.(ts|tsx|css)$/.test(path))
    .filter((path) => pixelText.test(readFileSync(path, 'utf8')));

  assert.deepEqual(offenders, []);
  assert.match(readSource('src/components/DailyWashChart.tsx'), /fontSize: '0\.75rem'/);
  assert.match(readSource('src/components/superadmin/MonthlyRevenueVolumeChart.tsx'), /fontSize: '0\.6875rem'/);
});