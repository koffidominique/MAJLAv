import assert from 'node:assert/strict';
import test from 'node:test';
import type { BrandAccentColor, Station } from '../src/types';
import {
  clearStoredBranding,
  getAccentPalette,
  resolveStationBranding,
  sanitizeBranding,
  saveStoredBranding,
} from '../src/lib/branding';

function withLocalStorage(run: () => void) {
  const values = new Map<string, string>();
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
        removeItem: (key: string) => values.delete(key),
      },
    },
  });
  try {
    run();
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
}

test('la couleur de marque enregistrée reste prioritaire sur un branding de station périmé', () => {
  withLocalStorage(() => {
    const station = { id: 'station-1', branding: { accentColor: 'sky' } } as Station;
    const saved = saveStoredBranding('station-1', { accentColor: 'rose' });

    assert.equal(saved.accentColor, 'rose');
    assert.equal(resolveStationBranding(station).accentColor, 'rose');
  });
});

test('une couleur personnalisée valide est conservée et transformée en palette sûre', () => {
  const branding = sanitizeBranding({ accentColor: '#12Ab34' });
  const palette = getAccentPalette(branding.accentColor);

  assert.equal(branding.accentColor, '#12ab34');
  assert.equal(palette.swatch, '#12ab34');
  assert.match(palette.gradientFrom, /^#[0-9a-f]{6}$/);
  assert.match(palette.gradientTo, /^#[0-9a-f]{6}$/);
  assert.equal(palette.shadow, 'rgba(18, 171, 52, 0.35)');
});

test('une valeur de couleur personnalisée invalide retombe sur la palette par défaut', () => {
  assert.equal(sanitizeBranding({ accentColor: '#zzzzzz' }).accentColor, 'sky');
});

test('une couleur personnalisée en notation courte (#rgb) est normalisée en #rrggbb', () => {
  const branding = sanitizeBranding({ accentColor: '#123' });
  assert.equal(branding.accentColor, '#112233');
  const palette = getAccentPalette(branding.accentColor);
  assert.equal(palette.swatch, '#112233');
  assert.match(palette.gradientFrom, /^#[0-9a-f]{6}$/);
  assert.equal(palette.shadow, 'rgba(17, 34, 51, 0.35)');
});

test('getAccentPalette normalise une notation courte directement', () => {
  const palette = getAccentPalette('#abc' as BrandAccentColor);
  assert.equal(palette.swatch, '#aabbcc');
});

test('une couleur hex courte invalide retombe sur la palette par défaut', () => {
  assert.equal(sanitizeBranding({ accentColor: '#zzz' }).accentColor, 'sky');
  assert.equal(getAccentPalette('#zzz' as BrandAccentColor).id, 'sky');
});

test('l’absence de branding local conserve le branding de la station', () => {
  withLocalStorage(() => {
    const station = { id: 'station-2', branding: { accentColor: 'emerald' } } as Station;
    assert.equal(resolveStationBranding(station).accentColor, 'emerald');
    clearStoredBranding('station-2');
  });
});
