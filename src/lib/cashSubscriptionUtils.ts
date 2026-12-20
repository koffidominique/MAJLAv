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
  return new RegExp(`^[0-9]{${CASH_REFERENCE_LENGTH}}$`).test(value);
}

/**
 * Defense in depth for legacy messages; never use this to display a stored code.
 * Request messages may contain a phone number, so they use contextual masking;
 * lifecycle messages also mask every standalone ten-digit sequence.
 */
export function redactCashReferenceText(value: string, maskStandalone = true): string {
  // Payment references and UUIDs are identifiers, not activation codes. Their
  // hexadecimal groups can randomly contain ten digits; protect those exact
  // tokens while redacting every other sensitive sequence.
  const identifiers: string[] = [];
  let result = value.replace(
    /(^|[^A-Za-z0-9])(CSH-[0-9A-F]{32}|[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12})(?=[^A-Za-z0-9]|$)/gi,
    (_match, prefix: string, identifier: string) => {
      const index = identifiers.push(identifier) - 1;
      return `${prefix}\uE000${index}\uE001`;
    },
  );
  result = result.replace(
    /((?:code|référence|reference|activation|validation)\b[^\n]{0,60}?)([0-9]{10})(?=[^0-9]|$)/gi,
    '$1[code masqué]',
  );
  result = result.replace(
    /([0-9]{10})(?=[^\n]{0,60}\b(?:code|référence|reference|activation|validation)\b)/gi,
    '[code masqué]',
  );
  if (maskStandalone) {
    result = result.replace(/(^|[^0-9])[0-9]{10}([^0-9]|$)/g, '$1[code masqué]$2');
    // A second pass handles two codes separated by one punctuation character.
    result = result.replace(/(^|[^0-9])[0-9]{10}([^0-9]|$)/g, '$1[code masqué]$2');
  }
  identifiers.forEach((identifier, index) => {
    result = result.split(`\uE000${index}\uE001`).join(identifier);
  });
  return result;
}

/**
 * Return true when free-text support content contains a validation code.
 * Labelled phone numbers and the existing CSH/UUID tracking identifiers are
 * preserved, matching the PostgreSQL message guard's fail-closed behavior.
 */
export function containsCashReferenceCode(value: string): boolean {
  // Mask tracking identifiers before compacting formatted numbers. This keeps
  // CSH references and UUIDs available as identifiers, not activation codes.
  const withoutIdentifiers = value.replace(
    /(^|[^A-Za-z0-9])(CSH-[0-9A-F]{32}|[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12})(?=[^A-Za-z0-9]|$)/gi,
    '$1[identifiant]',
  );
  const compacted = withoutIdentifiers.replace(/([0-9])[\s./-]+/g, '$1');
  const withLabelledPhonesMasked = compacted.replace(
    /(Téléphone|Telephone|telephone|Phone|phone|Tel|tel)[^0-9]{0,20}[0-9]{10}/gi,
    '[téléphone masqué]',
  );
  return redactCashReferenceText(withLabelledPhonesMasked, true) !== withLabelledPhonesMasked;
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
