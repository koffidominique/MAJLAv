import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import type { SyncQueueItem } from '../src/store/syncTypes.ts';

type Row = Record<string, unknown>;

interface Race {
  table: string;
  op: 'update' | 'delete';
  id: string;
  apply: (row: Row) => void;
}

function createFakeSupabase(initialTables: Record<string, Row[]>) {
  const tables: Record<string, Row[]> = {};
  for (const [name, rows] of Object.entries(initialTables)) tables[name] = rows.map((row) => ({ ...row }));
  const races: Race[] = [];
  const rpcCalls: string[] = [];

  const matches = (row: Row, id: string | null, updatedAt: string | null | undefined, isNull: boolean): boolean => {
    if (id !== null && row.id !== id) return false;
    if (updatedAt === undefined) return true;
    if (isNull) return row.updated_at == null;
    return row.updated_at === updatedAt;
  };

  const build = (table: string, op: 'select' | 'update' | 'delete' | 'upsert', body?: Row) => {
    let id: string | null = null;
    let localId: string | null = null;
    let updatedAt: string | null | undefined = undefined;
    let isNull = false;

    const builder: any = {
      select: () => builder,
      eq: (column: string, value: unknown) => {
        if (column === 'id') id = String(value);
        if (column === 'local_id') localId = String(value);
        if (column === 'updated_at') updatedAt = value as string;
        return builder;
      },
      is: (column: string, value: unknown) => {
        if (column === 'updated_at') {
          isNull = value === null;
          updatedAt = null;
        }
        return builder;
      },
      maybeSingle: async () => {
        const rows = tables[table] ?? [];
        if (op === 'select') {
          const row = rows.find((entry) => id !== null ? entry.id === id : localId !== null && entry.local_id === localId);
          return { data: row ?? null, error: null };
        }
        if (op === 'update' || op === 'delete') {
          const raceIndex = races.findIndex((race) => race.table === table && race.op === op && race.id === id);
          if (raceIndex !== -1) {
            const race = races[raceIndex]!;
            const target = rows.find((entry) => entry.id === id);
            if (target) race.apply(target);
            races.splice(raceIndex, 1);
          }
          const index = rows.findIndex((entry) => matches(entry, id, updatedAt, isNull));
          if (index === -1) return { data: null, error: null };
          if (op === 'delete') {
            const removed = rows[index];
            if (!removed) return { data: null, error: null };
            rows.splice(index, 1);
            return { data: { id: String(removed.id) }, error: null };
          }
          const updated: Row = { ...rows[index], ...body, updated_at: new Date().toISOString() };
          rows[index] = updated;
          return { data: { id: String(updated.id), updated_at: String(updated.updated_at) }, error: null };
        }
        const key = body!.local_id ?? body!.id;
        const existing = rows.find((entry) => entry.local_id === key || entry.id === key);
        if (existing) Object.assign(existing, body);
        else rows.push({ ...body });
        const saved = rows.find((entry) => entry.local_id === key || entry.id === key)!;
        return { data: { id: saved.id, updated_at: saved.updated_at ?? new Date().toISOString() }, error: null };
      },
      single: async () => builder.maybeSingle(),
    };
    return builder;
  };

  const supabase: any = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'usr_owner_1' } } } }),
    },
    from: (table: string) => ({
      select: () => build(table, 'select'),
      update: (body: Row) => build(table, 'update', body),
      delete: () => build(table, 'delete'),
      upsert: (row: Row) => build(table, 'upsert', row),
    }),
    rpc: async (name: string) => {
      rpcCalls.push(name);
      return { data: null, error: null };
    },
  };

  return {
    supabase,
    tables,
    rpcCalls,
    race(table: string, op: 'update' | 'delete', id: string, apply: (row: Row) => void) {
      races.push({ table, op, id, apply });
    },
    reset() {
      for (const key of Object.keys(tables)) delete tables[key];
      races.length = 0;
    },
  };
}

const fake = createFakeSupabase({});
mock.module('../src/lib/supabase.ts', {
  exports: {
    isSupabaseConfigured: true,
    supabase: fake.supabase,
  },
});

const { pushQueuedMutationToSupabase } = await import('../src/store/supabaseSyncRepository.ts');

const bayId = '11111111-1111-4111-8111-111111111111';
const expenseId = '22222222-2222-4222-8222-222222222222';
const t0 = '2026-12-20T10:00:00.000Z';
const t1 = '2026-12-20T11:00:00.000Z';
const t2 = '2026-12-20T12:00:00.000Z';
const t3 = '2026-12-20T13:00:00.000Z';

const identityStore = {
  getIdMappings: async () => ({}),
  registerIdMapping: async () => ({}),
};

function makeItem(overrides: Partial<SyncQueueItem> & Pick<SyncQueueItem, 'entity' | 'action' | 'entityId' | 'clientUpdatedAt'>): SyncQueueItem {
  return {
    id: `sq_${overrides.entityId}_${overrides.action}`,
    localId: overrides.localId ?? overrides.entityId,
    payload: {},
    createdAt: t0,
    retries: 0,
    status: 'pending',
    ...overrides,
  } as SyncQueueItem;
}

test('non-financial update rebases onto a concurrent older version and applies local changes', async () => {
  fake.reset();
  fake.tables.bays = [{
    id: bayId,
    local_id: bayId,
    station_id: 'st_1',
    name: 'Ancien',
    type: 'standard',
    status: 'available',
    estimated_minutes: 30,
    updated_at: t0,
  }];
  fake.race('bays', 'update', bayId, (row) => {
    row.updated_at = t1;
    row.name = 'Concurrent';
  });

  const result = await pushQueuedMutationToSupabase(makeItem({
    entity: 'bay',
    action: 'update',
    entityId: bayId,
    clientUpdatedAt: t2,
    payload: {
      id: bayId,
      stationId: 'st_1',
      name: 'Rebase local',
      type: 'haute_pression',
      status: 'available',
      estimatedMinutes: 25,
    },
  }), identityStore);

  assert.equal(result.remoteWins, undefined);
  const row = fake.tables.bays[0]!;
  assert.equal(row.name, 'Rebase local');
  assert.equal(row.type, 'haute_pression');
  assert.equal(row.estimated_minutes, 25);
});

test('non-financial update yields to a concurrent version newer than the queued mutation', async () => {
  fake.reset();
  fake.tables.bays = [{
    id: bayId,
    local_id: bayId,
    station_id: 'st_1',
    name: 'Ancien',
    type: 'standard',
    status: 'available',
    estimated_minutes: 30,
    updated_at: t0,
  }];
  fake.race('bays', 'update', bayId, (row) => {
    row.updated_at = t3;
    row.name = 'Serveur';
  });

  const result = await pushQueuedMutationToSupabase(makeItem({
    entity: 'bay',
    action: 'update',
    entityId: bayId,
    clientUpdatedAt: t2,
    payload: {
      id: bayId,
      stationId: 'st_1',
      name: 'Local perdant',
      type: 'standard',
      status: 'available',
      estimatedMinutes: 30,
    },
  }), identityStore);

  assert.equal(result.remoteWins, true);
  assert.equal(fake.tables.bays[0]!.name, 'Serveur');
});

test('financial update version conflict stays quarantined instead of auto-resolving', async () => {
  fake.reset();
  fake.tables.expenses = [{
    id: expenseId,
    local_id: expenseId,
    station_id: 'st_1',
    category: 'products',
    label: 'Shampoing',
    amount: 5000,
    payment_method: 'cash',
    expense_date: '2026-12-20',
    created_at: t0,
    updated_at: t0,
  }];
  fake.race('expenses', 'update', expenseId, (row) => {
    row.updated_at = t1;
    row.label = 'Concurrent';
  });

  await assert.rejects(
    () => pushQueuedMutationToSupabase(makeItem({
      entity: 'expense',
      action: 'update',
      entityId: expenseId,
      clientUpdatedAt: t2,
      payload: {
        id: expenseId,
        stationId: 'st_1',
        category: 'products',
        label: 'Local',
        amount: 7000,
        paymentMethod: 'cash',
        expenseDate: '2026-12-20',
      },
    }), identityStore),
    (error: unknown) => error instanceof Error && error.name === 'SyncConflictError'
  );
  assert.equal(fake.tables.expenses[0]!.label, 'Concurrent');
});

test('non-financial delete rebases onto a concurrent older version and deletes the row', async () => {
  fake.reset();
  fake.tables.bays = [{
    id: bayId,
    local_id: bayId,
    station_id: 'st_1',
    name: 'Ancien',
    type: 'standard',
    status: 'available',
    estimated_minutes: 30,
    updated_at: t0,
  }];
  fake.race('bays', 'delete', bayId, (row) => {
    row.updated_at = t1;
  });

  const result = await pushQueuedMutationToSupabase(makeItem({
    entity: 'bay',
    action: 'delete',
    entityId: bayId,
    clientUpdatedAt: t2,
    payload: { id: bayId },
  }), identityStore);

  assert.equal(result.remoteId, bayId);
  assert.equal(fake.tables.bays.length, 0);
});

test('financial delete version conflict stays quarantined instead of auto-resolving', async () => {
  fake.reset();
  fake.tables.expenses = [{
    id: expenseId,
    local_id: expenseId,
    station_id: 'st_1',
    category: 'products',
    label: 'Shampoing',
    amount: 5000,
    payment_method: 'cash',
    expense_date: '2026-12-20',
    created_at: t0,
    updated_at: t0,
  }];
  fake.race('expenses', 'delete', expenseId, (row) => {
    row.updated_at = t1;
  });

  await assert.rejects(
    () => pushQueuedMutationToSupabase(makeItem({
      entity: 'expense',
      action: 'delete',
      entityId: expenseId,
      clientUpdatedAt: t2,
      payload: { id: expenseId },
    }), identityStore),
    (error: unknown) => error instanceof Error && error.name === 'SyncConflictError'
  );
  assert.equal(fake.tables.expenses.length, 1);
});