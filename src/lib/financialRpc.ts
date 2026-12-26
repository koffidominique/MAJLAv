import { isSupabaseConfigured, supabase } from './supabase';
import { isUuid } from '../store/entityMapper';
import { measureRpcLatency } from './performance';
import type { PaymentMethod } from '../types';

export interface FinancialRpcResult<T = Record<string, unknown>> {
  ok: boolean;
  /** True when the remote DB does not yet expose the new RPC (migration pending). */
  rpcUnavailable?: boolean;
  data?: T;
  error?: string;
}

export interface StationDashboardMetrics {
  station_id: string;
  from: string;
  to: string;
  tickets_total: number;
  tickets_completed: number;
  tickets_paid: number;
  tickets_cancelled: number;
  gross_revenue: number;
  discounts_total: number;
  net_revenue: number;
  /** Historical alias of net_revenue (kept for existing consumers). */
  revenue_net: number;
  revenue_unpaid: number;
  refunds_total: number;
  expenses_total: number;
  commissions_total: number;
  net_profit_estimate: number;
  by_method: Record<string, number>;
}

function isRpcMissingError(error: { code?: string; message?: string }): boolean {
  const code = error.code ?? '';
  const message = (error.message ?? '').toLowerCase();
  return (
    code === '42883' ||
    code === 'PGRST202' ||
    message.includes('could not find the function') ||
    (message.includes('function') && message.includes('does not exist'))
  );
}

function canCallRemoteFinancialRpc(id?: string): boolean {
  if (!isSupabaseConfigured || !supabase) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (id !== undefined && !isUuid(id)) return false;
  return true;
}

async function invokeRpc<T>(
  fnName: string,
  params: Record<string, unknown>
): Promise<FinancialRpcResult<T>> {
  if (!supabase) return { ok: false, rpcUnavailable: true, error: 'Service serveur non configuré.' };
  const client = supabase;
  return measureRpcLatency(fnName, async () => {
    const { data, error } = await client.rpc(fnName, params);
    if (error) {
      if (isRpcMissingError(error)) {
        return {
          ok: false,
          rpcUnavailable: true,
          error: `Fonction serveur ${fnName} absente (migration SQL à déployer).`,
        };
      }
      return { ok: false, error: error.message || 'Opération refusée par le serveur.' };
    }
    return { ok: true, data: data as T };
  });
}

export async function payWashTicketRpc(input: {
  ticketId: string;
  paymentMethod?: PaymentMethod;
  amount?: number;
  externalReference?: string;
  idempotencyKey?: string;
}): Promise<FinancialRpcResult> {
  if (!canCallRemoteFinancialRpc(input.ticketId)) {
    return { ok: false, rpcUnavailable: true };
  }
  return invokeRpc('pay_wash_ticket', {
    p_ticket_id: input.ticketId,
    p_payment_method: input.paymentMethod ?? 'cash',
    p_amount: input.amount ?? null,
    p_external_reference: input.externalReference ?? null,
    p_idempotency_key: input.idempotencyKey ?? `pay:${input.ticketId}`,
  });
}

export async function refundPaymentRpc(input: {
  paymentId: string;
  reason: string;
  idempotencyKey?: string;
}): Promise<FinancialRpcResult> {
  if (!canCallRemoteFinancialRpc(input.paymentId)) {
    return { ok: false, rpcUnavailable: true };
  }
  return invokeRpc('refund_payment', {
    p_payment_id: input.paymentId,
    p_reason: input.reason.trim(),
    p_idempotency_key: input.idempotencyKey ?? `refund:${input.paymentId}`,
  });
}

export async function applyTicketDiscountRpc(input: {
  ticketId: string;
  discountAmount: number;
  reason: string;
}): Promise<FinancialRpcResult> {
  if (!canCallRemoteFinancialRpc(input.ticketId)) {
    return { ok: false, rpcUnavailable: true };
  }
  return invokeRpc('apply_ticket_discount', {
    p_ticket_id: input.ticketId,
    p_discount_amount: Math.round(input.discountAmount),
    p_reason: input.reason.trim(),
  });
}

export async function cancelWashTicketRpc(input: {
  ticketId: string;
  reason: string;
}): Promise<FinancialRpcResult> {
  if (!canCallRemoteFinancialRpc(input.ticketId)) {
    return { ok: false, rpcUnavailable: true };
  }
  return invokeRpc('cancel_wash_ticket', {
    p_ticket_id: input.ticketId,
    p_reason: input.reason.trim(),
  });
}

export async function openCashSessionRpc(input: {
  stationId: string;
  openingFloat: number;
  notes?: string;
  idempotencyKey?: string;
}): Promise<FinancialRpcResult> {
  if (!canCallRemoteFinancialRpc(input.stationId)) {
    return { ok: false, rpcUnavailable: true };
  }
  return invokeRpc('open_cash_session', {
    p_station_id: input.stationId,
    p_opening_float: Math.round(input.openingFloat),
    p_notes: input.notes?.trim() || null,
    p_idempotency_key: input.idempotencyKey ?? null,
  });
}

export async function closeCashSessionRpc(input: {
  sessionId: string;
  actualByMethod: Partial<Record<PaymentMethod, number>>;
  notes?: string;
}): Promise<FinancialRpcResult> {
  if (!canCallRemoteFinancialRpc(input.sessionId)) {
    return { ok: false, rpcUnavailable: true };
  }
  return invokeRpc('close_cash_session', {
    p_session_id: input.sessionId,
    p_actual_by_method: input.actualByMethod,
    p_notes: input.notes?.trim() || null,
  });
}

export async function completeWashTicketRpc(input: {
  ticketId: string;
}): Promise<FinancialRpcResult> {
  if (!canCallRemoteFinancialRpc(input.ticketId)) {
    return { ok: false, rpcUnavailable: true };
  }
  return invokeRpc('complete_wash_ticket', {
    ticket_id: input.ticketId,
  });
}

export async function fetchStationDashboardMetricsRpc(input: {
  stationId: string;
  fromIso?: string;
  toIso?: string;
}): Promise<FinancialRpcResult<StationDashboardMetrics>> {
  if (!canCallRemoteFinancialRpc(input.stationId)) {
    return { ok: false, rpcUnavailable: true };
  }
  const params: Record<string, unknown> = { p_station_id: input.stationId };
  if (input.fromIso) params.p_from = input.fromIso;
  if (input.toIso) params.p_to = input.toIso;
  return invokeRpc<StationDashboardMetrics>('get_station_dashboard_metrics', params);
}
