import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PUSH_PREFERENCES, categoryFor } from '../src/lib/pushPreferences';
import type { AppNotification } from '../src/lib/p2';

function notification(kind: AppNotification['kind']): AppNotification {
  return {
    id: `notif_${kind}`,
    kind,
    severity: 'info',
    title: 'Alerte',
    message: 'Alerte de test',
    createdAt: new Date(0).toISOString(),
    tab: 'tickets',
  };
}

test('les événements critiques sont mappés vers leurs catégories push', () => {
  assert.equal(categoryFor(notification('cash')), 'cash');
  assert.equal(categoryFor(notification('cancellation')), 'cancellations');
  assert.equal(categoryFor(notification('subscription')), 'subscription');
});

test('les catégories push critiques sont activées par défaut', () => {
  assert.equal(DEFAULT_PUSH_PREFERENCES.cash, true);
  assert.equal(DEFAULT_PUSH_PREFERENCES.cancellations, true);
  assert.equal(DEFAULT_PUSH_PREFERENCES.subscription, true);
});