import assert from 'node:assert/strict';
import test from 'node:test';
import type { Station } from '../src/types';
import { clearStoredBranding, resolveStationBranding, saveStoredBranding } from '../src/lib/branding';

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

test('l’absence de branding local conserve le branding de la station', () => {
  withLocalStorage(() => {
    const station = { id: 'station-2', branding: { accentColor: 'emerald' } } as Station;
    assert.equal(resolveStationBranding(station).accentColor, 'emerald');
    clearStoredBranding('station-2');
  });
});
