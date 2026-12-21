import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { indexedDB } from 'fake-indexeddb';
import {
  enqueueSyncMutation,
  enqueueSyncMutations,
  discardSyncMutation,
  getPendingSyncMutations,
  hydrateOfflineDatabase,
  saveDatabaseToIDB,
  saveSessionToIDB,
} from '../src/store/offlineDb.ts';
import { INITIAL_DB } from '../src/store/seedData.ts';
import { applyRealtimeChange } from '../src/store/realtime.ts';
import { diffDatabases } from '../src/store/databaseDiff.ts';
import {
  fcfAmountSchema,
  FCFA_MESSAGE,
  optionalCiPhoneSchema,
  CI_PHONE_MESSAGE,
  stationSchema,
  withCiPhoneFallback,
} from '../src/lib/validation/schemas.ts';
import { resolvePermissions } from '../src/lib/permissions.ts';
import { parseRouteHash } from '../src/router/types.ts';
import { setupPwaNotifications, showPwaNotification } from '../src/lib/pwaNotifications.ts';
import type { ERPDatabase, UserAccount } from '../src/types.ts';

const values = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => values.set(key, String(value)),
  removeItem: (key: string) => values.delete(key),
  clear: () => values.clear(),
  key: (index: number) => [...values.keys()][index] ?? null,
  get length() { return values.size; },
};

Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock, configurable: true });
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
Object.defineProperty(globalThis, 'window', {
  value: { indexedDB, localStorage: localStorageMock, location: { href: 'https://example.test/' } },
  configurable: true,
});

class MockNotification {
  static permission: NotificationPermission = 'granted';
  static requestPermission = async (): Promise<NotificationPermission> => MockNotification.permission;
  static shown: Array<{ title: string; options?: NotificationOptions }> = [];
  constructor(title: string, options?: NotificationOptions) {
    MockNotification.shown.push({ title, options });
  }
}
Object.defineProperty(globalThis, 'Notification', { value: MockNotification, configurable: true });
Object.defineProperty(globalThis.window, 'Notification', { value: MockNotification, configurable: true });

function emptyDatabase(): ERPDatabase {
  return { ...INITIAL_DB, users: [], stations: [], supportTickets: [] };
}

function user(role: UserAccount['role'], plan: UserAccount['plan'] = 'pro'): UserAccount {
  return {
    id: `usr_${role}`,
    fullName: 'Test',
    email: 'test@example.ci',
    phone: '+225 07 00 00 00 00',
    role,
    plan,
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
    city: 'Abidjan',
    commune: 'Cocody',
    onboardingCompleted: true,
    permissions: {
      canDeleteTickets: false,
      canViewProfit: false,
      canManagePricing: false,
      canCloseCash: false,
      canManageTeam: false,
    },
  } as UserAccount;
}

test('P1 runtime: validations métier et permissions', async (t) => {
  await t.test('téléphone optionnel et montant FCFA', () => {
    assert.equal(optionalCiPhoneSchema.safeParse('+225 ').success, false);
    assert.equal(optionalCiPhoneSchema.safeParse('+225 ').error?.issues[0]?.message, CI_PHONE_MESSAGE);
    assert.equal(optionalCiPhoneSchema.safeParse('').success, true);
    assert.equal(optionalCiPhoneSchema.safeParse('+225 07 00 00 00 00').success, true);
    const nullAmount = fcfAmountSchema.safeParse(null);
    assert.equal(nullAmount.success, false);
    assert.equal(nullAmount.error?.issues[0]?.message, FCFA_MESSAGE);
    assert.equal(fcfAmountSchema.safeParse('2500').data, 2500);
  });

  await t.test('onboarding réutilise le téléphone station pour un gérant vide', () => {
    const stationPhone = '+225 05 00 00 00 00';
    const validation = stationSchema.safeParse({
      name: 'Station test',
      city: 'Abidjan',
      commune: 'Cocody',
      phone: stationPhone,
      openingHours: '07:00 - 20:00',
      managerName: 'Gérant test',
      managerPhone: withCiPhoneFallback('+225 ', stationPhone),
      commissionRate: 20,
    });
    assert.equal(validation.success, true);
    assert.equal(withCiPhoneFallback('', stationPhone), stationPhone);
    assert.equal(withCiPhoneFallback('+225 07', stationPhone), '+225 07');
  });

  await t.test('rôles et plans restent centralisés', () => {
    const owner = resolvePermissions(user('owner'));
    assert.equal(owner.canAccessWebmaster, false);
    assert.equal(owner.canAccessTab('reports'), true);
    const manager = resolvePermissions(user('manager', 'free_trial'));
    assert.equal(manager.canAccessTab('fleets'), false);
    assert.equal(manager.canAccessTab('reports'), false);
    const cashier = resolvePermissions(user('cashier'));
    assert.equal(cashier.canCollectPayment, true);
    assert.equal(cashier.canManageStations, false);
    const restricted = resolvePermissions({
      ...user('manager'),
      permissions: {
        canAccessCash: false,
        canCollectPayments: false,
        canCloseCash: false,
        canManagePricing: true,
        canApplyDiscounts: false,
        canDeleteTickets: false,
        canViewProfit: false,
        canManageTeam: false,
      },
    });
    assert.equal(restricted.canAccessCash, false);
    assert.equal(restricted.canCollectPayment, false);
    assert.equal(restricted.canManagePricing, true);
    assert.equal(restricted.canApplyDiscounts, false);
    assert.equal(resolvePermissions(user('super_admin')).canAccessWebmaster, true);
  });

  await t.test('routes Webmaster pour chaque écran', () => {
    const clients = parseRouteHash('#/webmaster/clients');
    assert.equal(clients.name, 'webmaster');
    if (clients.name === 'webmaster') {
      assert.equal(clients.tab, 'clients');
      assert.equal(clients.path, '/webmaster/clients');
    }
    const payments = parseRouteHash('#/webmaster/payments');
    if (payments.name === 'webmaster') assert.equal(payments.tab, 'payments');
    const consoleRoute = parseRouteHash('#/webmaster');
    if (consoleRoute.name === 'webmaster') assert.equal(consoleRoute.tab, 'console');
  });
});

test('P1 runtime: IndexedDB et file persistée', async (t) => {
  await t.test('snapshot et session survivent à une nouvelle hydration', async () => {
    const snapshot = {
      ...emptyDatabase(),
      stations: [{
        id: 'st_p1_test', name: 'Station test', ownerId: 'usr_test', commune: 'Cocody', city: 'Abidjan',
        phone: '+225 07 00 00 00 00', openingHours: '08:00-18:00', managerName: 'Test', managerPhone: '+225 07 00 00 00 00',
        commissionRate: 0, pricing: { formulas: [] }, createdAt: '2026-01-01T00:00:00.000Z',
      }],
    } as ERPDatabase;
    await saveDatabaseToIDB(snapshot);
    await saveSessionToIDB('usr_test');
    const hydrated = await hydrateOfflineDatabase();
    assert.equal(hydrated.engine, 'indexeddb');
    assert.equal(hydrated.sessionUserId, 'usr_test');
    assert.equal(hydrated.db.stations[0]?.id, 'st_p1_test');
  });

  await t.test('create puis update sont coalescés et delete annule le create pending', async () => {
    const entityId = 'tsk_p1_coalesce';
    await enqueueSyncMutation({
      entity: 'task', action: 'create', entityId, label: 'test',
      payload: { id: entityId, title: 'Premier', kind: 'routine' },
      clientUpdatedAt: '2026-01-01T00:00:00.000Z',
    });
    await enqueueSyncMutation({
      entity: 'task', action: 'update', entityId, label: 'test',
      payload: { id: entityId, title: 'Second', kind: 'urgent' },
      clientUpdatedAt: '2026-01-01T00:01:00.000Z',
    });
    const pending = await getPendingSyncMutations();
    const item = pending.find((entry) => entry.entityId === entityId);
    assert.equal(pending.filter((entry) => entry.entityId === entityId).length, 1);
    assert.equal(item?.action, 'create');
    assert.equal(item?.payload.title, 'Second');
    assert.equal(item?.payload.kind, 'urgent');
    const rehydrated = await hydrateOfflineDatabase();
    assert.ok(rehydrated.pendingCount >= 1);
    assert.ok((await getPendingSyncMutations()).some((entry) => entry.entityId === entityId));
    const cancelled = await enqueueSyncMutation({
      entity: 'task', action: 'delete', entityId, label: 'test',
      payload: { id: entityId }, clientUpdatedAt: '2026-01-01T00:02:00.000Z',
    });
    assert.equal(cancelled, null);
    assert.equal((await getPendingSyncMutations()).some((entry) => entry.entityId === entityId), false);
  });

  await t.test('les messages Support sont persistés avec leur propre mutation de replay', async () => {
    const ticketId = 'sup_p1_persist';
    const messageId = 'msg_p1_persist';
    const ticket = {
      id: ticketId,
      localId: ticketId,
      userId: 'usr_test',
      ownerName: 'Test',
      stationName: 'Station',
      subject: 'Sujet non sensible',
      priority: 'normal',
      status: 'open',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      messages: [{
        id: messageId,
        localId: messageId,
        ticketId,
        senderId: 'usr_test',
        senderRole: 'owner',
        senderName: 'Test',
        body: 'Message persistant',
        createdAt: '2026-01-01T00:00:00.000Z',
      }],
    } as ERPDatabase['supportTickets'][number];
    const changes = diffDatabases(
      emptyDatabase(),
      { ...emptyDatabase(), supportTickets: [ticket] },
      'usr_test',
    );
    await enqueueSyncMutations(changes);
    const queued = (await getPendingSyncMutations()).filter((item) =>
      item.entityId === ticketId || item.entityId === messageId);
    try {
      const support = queued.find((item) => item.entityId === ticketId);
      const message = queued.find((item) => item.entityId === messageId);
      assert.equal(support?.entity, 'support');
      assert.equal(message?.entity, 'supportMessage');
      assert.equal(message?.localId, messageId);
      assert.equal(message?.payload.localId, messageId);
      assert.equal(message?.payload.ticketId, ticketId);
    } finally {
      for (const item of queued) await discardSyncMutation(item.id);
    }
  });
});

test('P1 runtime: Realtime incrémental', async (t) => {
  await t.test('insert, update et delete d’une tâche', () => {
    let db = emptyDatabase();
    const inserted = applyRealtimeChange(db, {
      table: 'daily_tasks', eventType: 'INSERT',
      row: { id: 'tsk_remote', station_id: 'st_test', title: 'Remote', kind: 'routine', completed: false },
    }, [], {});
    assert.equal(inserted.tasks[0]?.title, 'Remote');
    db = inserted;
    db = applyRealtimeChange(db, {
      table: 'daily_tasks', eventType: 'UPDATE',
      row: { id: 'tsk_remote', title: 'Modifié', completed: true },
    }, [], {});
    assert.equal(db.tasks[0]?.title, 'Modifié');
    assert.equal(db.tasks[0]?.completed, true);
    assert.equal(db.tasks[0]?.stationId, 'st_test');
    assert.equal(db.tasks[0]?.kind, 'routine');
    db = applyRealtimeChange(db, {
      table: 'daily_tasks', eventType: 'DELETE', row: { id: 'tsk_remote' }, oldRow: {},
    }, [], {});
    assert.equal(db.tasks.length, 0);
  });

  await t.test('un changement local plus récent n’est pas écrasé', () => {
    const db = emptyDatabase();
    const pending = [{
      id: 'sq_test', entity: 'task' as const, action: 'update' as const, label: 'local',
      entityId: 'tsk_remote', localId: 'tsk_remote', payload: { id: 'tsk_remote' },
      clientUpdatedAt: '2026-01-02T00:00:00.000Z', createdAt: '2026-01-02T00:00:00.000Z',
      retries: 0, status: 'pending' as const,
    }];
    const next = applyRealtimeChange(db, {
      table: 'daily_tasks', eventType: 'UPDATE',
      row: { id: 'tsk_remote', station_id: 'st_test', title: 'Ancien', updated_at: '2026-01-01T00:00:00.000Z' },
    }, pending, {});
    assert.equal(next, db);
  });

  await t.test('les messages support sont ajoutés à leur conversation', () => {
    const db = {
      ...emptyDatabase(),
      supportTickets: [{
        id: 'sup_test', userId: 'usr_test', ownerName: 'Test', stationName: 'Station test', subject: 'Aide',
        priority: 'normal', status: 'open', messages: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      }],
    } as ERPDatabase;
    const next = applyRealtimeChange(db, {
      table: 'support_messages', eventType: 'INSERT',
      row: { id: 'msg_test', ticket_id: 'sup_test', sender_id: 'usr_test', body: 'Bonjour', created_at: '2026-01-01T00:00:00.000Z' },
    }, [], {});
    assert.equal(next.supportTickets[0]?.messages[0]?.body, 'Bonjour');
  });

  await t.test('un chat cash identifie le super admin sans exposer son profil', () => {
    const db = {
      ...emptyDatabase(),
      users: [user('owner')],
      supportTickets: [{
        id: 'sup_cash', userId: 'usr_owner', subscriptionRequestId: 'req_cash',
        ownerName: 'Owner', stationName: 'Station', subject: 'Souscription espèces',
        priority: 'normal', status: 'open', messages: [],
        createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      }],
    } as ERPDatabase;
    const next = applyRealtimeChange(db, {
      table: 'support_messages', eventType: 'INSERT',
      row: { id: 'msg_admin', ticket_id: 'sup_cash', sender_id: 'usr_super_admin', body: 'Réponse privée', created_at: '2026-01-01T00:00:00.000Z' },
    }, [], {});
    assert.equal(next.supportTickets[0]?.messages[0]?.senderRole, 'super_admin');
    assert.equal(next.supportTickets[0]?.messages[0]?.senderName, 'Super admin');
  });

  await t.test('un message replayé conserve son identité locale pendant Realtime', () => {
    const remoteTicketId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const remoteMessageId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const db = {
      ...emptyDatabase(),
      users: [user('owner')],
      supportTickets: [{
        id: 'sup_local', localId: 'sup_local', userId: 'usr_owner', subscriptionRequestId: 'req_cash',
        ownerName: 'Owner', stationName: 'Station', subject: 'Souscription espèces',
        priority: 'normal', status: 'open',
        messages: [{
          id: 'msg_local', localId: 'msg_local', ticketId: 'sup_local', senderId: 'usr_owner',
          senderRole: 'owner', senderName: 'Owner', body: 'Brouillon',
          createdAt: '2026-01-01T00:00:00.000Z',
        }],
        createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      }],
    } as ERPDatabase;
    const mappings = { sup_local: remoteTicketId, msg_local: remoteMessageId };
    const inserted = applyRealtimeChange(db, {
      table: 'support_messages', eventType: 'INSERT',
      row: {
        id: remoteMessageId, local_id: 'msg_local', ticket_id: remoteTicketId,
        sender_id: 'usr_owner', body: 'Message persisté',
        created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
      },
    }, [], mappings);
    const reconciled = inserted.supportTickets[0]?.messages[0];
    assert.equal(inserted.supportTickets[0]?.messages.length, 1);
    assert.equal(reconciled?.id, remoteMessageId);
    assert.equal(reconciled?.ticketId, 'sup_local');
    assert.equal(reconciled?.localId, 'msg_local');

    const updated = applyRealtimeChange(inserted, {
      table: 'support_messages', eventType: 'UPDATE',
      row: { id: remoteMessageId, body: 'Message corrigé', updated_at: '2026-01-01T00:01:00.000Z' },
    }, [], mappings);
    const partial = updated.supportTickets[0]?.messages[0];
    assert.equal(partial?.body, 'Message corrigé');
    assert.equal(partial?.senderId, 'usr_owner');
    assert.equal(partial?.senderRole, 'owner');
    assert.equal(partial?.localId, 'msg_local');
    assert.equal(partial?.ticketId, 'sup_local');
  });
});

test('P1 runtime: notifications PWA', async (t) => {
  await t.test('notification locale autorisée', async () => {
    MockNotification.shown = [];
    MockNotification.permission = 'granted';
    assert.equal(await showPwaNotification('LavePro', 'Test', 'test'), true);
    assert.equal(MockNotification.shown.length, 1);
  });

  await t.test('permission refusée', async () => {
    MockNotification.shown = [];
    MockNotification.permission = 'denied';
    assert.equal(await showPwaNotification('LavePro', 'Test', 'test'), false);
    assert.equal(MockNotification.shown.length, 0);
  });

  await t.test('demande d’autorisation push refusée', async () => {
    MockNotification.permission = 'denied';
    Object.defineProperty(globalThis.navigator, 'serviceWorker', { value: {}, configurable: true });
    const result = await setupPwaNotifications();
    assert.equal(result.ok, false);
    assert.equal(result.mode, 'local');
  });

  await t.test('notifications locales après autorisation', async () => {
    MockNotification.permission = 'granted';
    Object.defineProperty(globalThis.navigator, 'serviceWorker', { value: {}, configurable: true });
    const result = await setupPwaNotifications();
    assert.equal(result.ok, true);
    assert.equal(result.mode, 'local');
  });
});
