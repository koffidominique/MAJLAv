import assert from 'node:assert/strict';
import test from 'node:test';
import { buildNotifications } from '../src/lib/p2.ts';
import type { ERPDatabase, Station, UserAccount } from '../src/types.ts';

const now = new Date('2026-12-22T12:00:00.000Z');
const iso = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60_000).toISOString();

const station = { id: 'st_alpha' } as unknown as Station;
const user = { id: 'usr_owner_1', fullName: 'Awa', plan: 'starter' } as unknown as UserAccount;

function dbWith(overrides: Record<string, unknown>): ERPDatabase {
  return {
    tickets: [],
    inventory: [],
    supportTickets: [],
    fleetInvoices: [],
    fleetAccounts: [],
    cashSessions: [],
    subscriptionRequests: [],
    ...overrides,
  } as unknown as ERPDatabase;
}

test('buildNotifications: surfaces a recent cash discrepancy', () => {
  const notifications = buildNotifications(
    dbWith({
      cashSessions: [{
        id: 'cas_1',
        stationId: 'st_alpha',
        status: 'closed',
        difference: -1500,
        closedAt: iso(30),
      }],
    }),
    station,
    user,
    now
  );
  const cash = notifications.filter((notification) => notification.kind === 'cash');
  assert.equal(cash.length, 1);
  assert.equal(cash[0]!.severity, 'warning');
  assert.equal(cash[0]!.tab, 'finance');
  assert.match(cash[0]!.message, /1\s500 FCFA/);
  assert.match(cash[0]!.message, /manquant/);
});

test('buildNotifications: marks large cash discrepancies as dangerous', () => {
  const notifications = buildNotifications(
    dbWith({
      cashSessions: [{
        id: 'cas_2',
        stationId: 'st_alpha',
        status: 'closed',
        difference: 12000,
        closedAt: iso(10),
      }],
    }),
    station,
    user,
    now
  );
  assert.equal(notifications.find((notification) => notification.kind === 'cash')?.severity, 'danger');
});

test('buildNotifications: ignores cash sessions closed outside the recent window', () => {
  const notifications = buildNotifications(
    dbWith({
      cashSessions: [{
        id: 'cas_3',
        stationId: 'st_alpha',
        status: 'closed',
        difference: -900,
        closedAt: iso(25 * 60),
      }],
    }),
    station,
    user,
    now
  );
  assert.equal(notifications.filter((notification) => notification.kind === 'cash').length, 0);
});

test('buildNotifications: surfaces a recent ticket cancellation with its reason', () => {
  const notifications = buildNotifications(
    dbWith({
      tickets: [{
        id: 'tkt_1',
        stationId: 'st_alpha',
        status: 'cancelled',
        ticketNumber: 'LAV-0042',
        plateNumber: 'ABC 123',
        cancelReason: 'Client indisponible',
        cancelledAt: iso(45),
      }],
    }),
    station,
    user,
    now
  );
  const cancellation = notifications.filter((notification) => notification.kind === 'cancellation');
  assert.equal(cancellation.length, 1);
  assert.equal(cancellation[0]!.tab, 'tickets');
  assert.match(cancellation[0]!.message, /LAV-0042/);
  assert.match(cancellation[0]!.message, /Client indisponible/);
});

test('buildNotifications: ignores ticket cancellations outside the recent window', () => {
  const notifications = buildNotifications(
    dbWith({
      tickets: [{
        id: 'tkt_2',
        stationId: 'st_alpha',
        status: 'cancelled',
        ticketNumber: 'LAV-0043',
        plateNumber: 'XYZ 999',
        cancelledAt: iso(48 * 60),
      }],
    }),
    station,
    user,
    now
  );
  assert.equal(notifications.filter((notification) => notification.kind === 'cancellation').length, 0);
});

test('buildNotifications: surfaces a pending subscription request for the current owner only', () => {
  const notifications = buildNotifications(
    dbWith({
      subscriptionRequests: [
        {
          id: 'req_1',
          userId: 'usr_owner_1',
          status: 'pending',
          requestedPlan: 'starter',
          amount: 10000,
          paymentMethod: 'wave',
          createdAt: iso(5),
        },
        {
          id: 'req_2',
          userId: 'usr_other_1',
          status: 'pending',
          requestedPlan: 'pro',
          amount: 25000,
          paymentMethod: 'cash',
          createdAt: iso(5),
        },
      ],
    }),
    station,
    user,
    now
  );
  const subscription = notifications.filter((notification) => notification.kind === 'subscription');
  assert.equal(subscription.length, 1);
  assert.equal(subscription[0]!.tab, 'subscription');
  assert.match(subscription[0]!.message, /Starter/);
  assert.match(subscription[0]!.message, /10\s000 FCFA/);
});

test('buildNotifications: surfaces a low-stock alert with supplier and reorder suggestion', () => {
  const notifications = buildNotifications(
    dbWith({
      inventory: [{
        id: 'inv_1',
        stationId: 'st_alpha',
        name: 'Shampoing',
        category: 'shampoing',
        quantity: 2,
        unit: 'bidons',
        minThreshold: 5,
        unitCost: 1500,
        supplierName: 'Savon Pro',
        supplierPhone: '+225 07 00 00 00',
        updatedAt: iso(10),
      }],
    }),
    station,
    user,
    now
  );
  const stock = notifications.filter((notification) => notification.kind === 'stock');
  assert.equal(stock.length, 1);
  assert.equal(stock[0]!.severity, 'warning');
  assert.equal(stock[0]!.tab, 'finance');
  assert.match(stock[0]!.message, /Shampoing/);
  assert.match(stock[0]!.message, /2 bidons/);
  assert.match(stock[0]!.message, /seuil 5/);
  assert.match(stock[0]!.message, /Savon Pro/);
  assert.match(stock[0]!.message, /\+225 07 00 00 00/);
  assert.match(stock[0]!.message, /Commande suggérée/);
  assert.match(stock[0]!.message, /12\s000 FCFA/); // target max(10,6)=10, gap 8, 8*1500=12000
});

test('buildNotifications: marks empty stock as danger with default supplier', () => {
  const notifications = buildNotifications(
    dbWith({
      inventory: [{
        id: 'inv_2',
        stationId: 'st_alpha',
        name: 'Cire',
        category: 'cire',
        quantity: 0,
        unit: 'bidons',
        minThreshold: 3,
        unitCost: 3000,
        updatedAt: iso(5),
      }],
    }),
    station,
    user,
    now
  );
  const stock = notifications.filter((notification) => notification.kind === 'stock');
  assert.equal(stock.length, 1);
  assert.equal(stock[0]!.severity, 'danger');
  assert.equal(stock[0]!.title, 'Stock épuisé');
  assert.match(stock[0]!.message, /Fournisseur non renseigné/);
});

test('buildNotifications: ignores items above threshold', () => {
  const notifications = buildNotifications(
    dbWith({
      inventory: [{
        id: 'inv_3',
        stationId: 'st_alpha',
        name: 'Cire',
        category: 'cire',
        quantity: 10,
        unit: 'bidons',
        minThreshold: 5,
        unitCost: 3000,
        updatedAt: iso(5),
      }],
    }),
    station,
    user,
    now
  );
  assert.equal(notifications.filter((notification) => notification.kind === 'stock').length, 0);
});

test('buildNotifications: only surfaces stock alerts for the active station', () => {
  const notifications = buildNotifications(
    dbWith({
      inventory: [{
        id: 'inv_4',
        stationId: 'st_other',
        name: 'Shampoing',
        category: 'shampoing',
        quantity: 1,
        unit: 'bidons',
        minThreshold: 5,
        unitCost: 1500,
        supplierName: 'Savon Pro',
        updatedAt: iso(5),
      }],
    }),
    station,
    user,
    now
  );
  assert.equal(notifications.filter((notification) => notification.kind === 'stock').length, 0);
});