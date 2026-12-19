import { PLANS } from '../constants';
import type { PlanId, SubscriptionRequest } from '../types';

export type PaidPlan = Extract<PlanId, 'starter' | 'pro'>;

export const CASH_REFERENCE_LENGTH = 10;
export const CASH_REFERENCE_EXPIRY_HOURS = 24;

/** Keep the input human-friendly while enforcing exactly ten digits at the API boundary. */
export function normalizeCashReference(value: string): string {
  return value.replace(/\s/g, '');
}

export function isValidCashReference(value: string): boolean {
  return new RegExp(`^\\d{${CASH_REFERENCE_LENGTH}}$`).test(value);
}

export function isPaidPlan(plan: PlanId): plan is PaidPlan {
  return plan === 'starter' || plan === 'pro';
}

export function isCashPaymentMethod(value: unknown): boolean {
  return String(value ?? '').trim().toLowerCase() === 'cash';
}

export function isCashSubscriptionRequest(
  request: Pick<SubscriptionRequest, 'paymentMethod'> & Partial<Pick<SubscriptionRequest, 'provider'>>,
): boolean {
  return isCashPaymentMethod(request.paymentMethod) || isCashPaymentMethod(request.provider);
}

export function planPrice(plan: PaidPlan): number {
  return PLANS[plan].priceMonthly;
}
