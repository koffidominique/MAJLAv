import assert from 'node:assert/strict';
import test from 'node:test';
import {
  captureException,
  captureMessage,
  registerMonitoringDriver,
  setMonitoringContext,
  setMonitoringUser,
  type ErrorContext,
  type MonitoringDriver,
} from '../src/lib/monitoring';

interface RecordedEvent {
  kind: 'exception' | 'message' | 'user' | 'context' | 'breadcrumb';
  payload: unknown;
}

class RecordingDriver implements MonitoringDriver {
  events: RecordedEvent[] = [];
  captureException(error: unknown, context?: ErrorContext): void {
    this.events.push({ kind: 'exception', payload: { error, context } });
  }
  captureMessage(message: string, context?: ErrorContext): void {
    this.events.push({ kind: 'message', payload: { message, context } });
  }
  setUser(userId: string | null, stationId?: string | null): void {
    this.events.push({ kind: 'user', payload: { userId, stationId } });
  }
  setContext(key: string, value: Record<string, unknown>): void {
    this.events.push({ kind: 'context', payload: { key, value } });
  }
  breadcrumb(message: string, context?: ErrorContext): void {
    this.events.push({ kind: 'breadcrumb', payload: { message, context } });
  }
}

function ctxOf(evt: RecordedEvent): ErrorContext | undefined {
  return (evt.payload as { context?: ErrorContext }).context;
}

test('captureException enregistre le contexte métier (station, user, entity, action)', () => {
  const driver = new RecordingDriver();
  registerMonitoringDriver(driver);
  const err = new Error('échec de push');
  captureException(err, {
    stationId: 'station-1',
    userId: 'user-1',
    entity: 'ticket',
    action: 'create',
    errorType: 'sync_error',
    severity: 'high',
    extra: { retries: 3 },
  });
  assert.equal(driver.events.length, 1);
  const evt = driver.events[0];
  assert.ok(evt);
  assert.equal(evt.kind, 'exception');
  const context = ctxOf(evt);
  assert.equal(context?.stationId, 'station-1');
  assert.equal(context?.userId, 'user-1');
  assert.equal(context?.entity, 'ticket');
  assert.equal(context?.action, 'create');
  assert.equal(context?.errorType, 'sync_error');
  assert.equal(context?.severity, 'high');
  assert.equal(context?.extra?.retries, 3);
});

test('setMonitoringUser et setMonitoringContext sont transmis', () => {
  const driver = new RecordingDriver();
  registerMonitoringDriver(driver);
  setMonitoringUser('user-1', 'station-1');
  setMonitoringContext('plan', { name: 'pro' });
  assert.equal(driver.events.length, 2);
  assert.equal(driver.events[0]?.kind, 'user');
  assert.equal(driver.events[1]?.kind, 'context');
});

test('captureMessage enregistre un message avec contexte', () => {
  const driver = new RecordingDriver();
  registerMonitoringDriver(driver);
  captureMessage('lecture supabase échouée', { errorType: 'supabase_read', entity: 'tickets' });
  assert.equal(driver.events.length, 1);
  const evt = driver.events[0];
  assert.ok(evt);
  assert.equal(evt.kind, 'message');
  const context = ctxOf(evt);
  assert.equal(context?.errorType, 'supabase_read');
  assert.equal(context?.entity, 'tickets');
});

test('registerMonitoringDriver échange le driver actif', () => {
  const first = new RecordingDriver();
  registerMonitoringDriver(first);
  const second = new RecordingDriver();
  const restored = registerMonitoringDriver(second);
  assert.equal(restored, first);
});
