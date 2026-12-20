import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  applyTicketDiscountRpc,
  cancelWashTicketRpc,
  closeCashSessionRpc,
  completeWashTicketRpc,
  fetchStationDashboardMetricsRpc,
  openCashSessionRpc,
  payWashTicketRpc,
  refundPaymentRpc,
} from '../src/lib/financialRpc.ts';

test('financialRpc: safely returns rpcUnavailable without network when Supabase is not configured or ID is local', async () => {
  const localResults = await Promise.all([
    payWashTicketRpc({ ticketId: 'tkt_local_1', paymentMethod: 'cash', amount: 3000 }),
    refundPaymentRpc({ paymentId: 'pay_local_1', reason: 'Double encaissement' }),
    applyTicketDiscountRpc({ ticketId: 'tkt_local_1', discountAmount: 500, reason: 'Client fidèle' }),
    cancelWashTicketRpc({ ticketId: 'tkt_local_1', reason: 'Erreur de saisie' }),
    openCashSessionRpc({ stationId: 'st_local_1', openingFloat: 15000 }),
    closeCashSessionRpc({ sessionId: 'cash_local_1', actualByMethod: { cash: 45000 } }),
    completeWashTicketRpc({ ticketId: 'tkt_local_1' }),
    fetchStationDashboardMetricsRpc({ stationId: 'st_local_1' }),
  ]);

  for (const res of localResults) {
    assert.equal(res.ok, false);
    assert.equal(res.rpcUnavailable, true);
  }
});

test('financialRpc: rejects remote call cleanly when Supabase client is absent even for valid UUIDs', async () => {
  const uuid = '11111111-1111-4111-8111-111111111111';
  const payRes = await payWashTicketRpc({ ticketId: uuid, paymentMethod: 'cash', amount: 3000 });
  const completeRes = await completeWashTicketRpc({ ticketId: uuid });
  const metricsRes = await fetchStationDashboardMetricsRpc({ stationId: uuid });

  assert.equal(payRes.ok, false);
  assert.equal(payRes.rpcUnavailable, true);
  assert.equal(completeRes.ok, false);
  assert.equal(completeRes.rpcUnavailable, true);
  assert.equal(metricsRes.ok, false);
  assert.equal(metricsRes.rpcUnavailable, true);
});
