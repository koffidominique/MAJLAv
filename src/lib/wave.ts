import { supabase } from './supabase';
import { CASH_ONLY_PAYMENTS } from '../constants';
import type { ManagerPermissions, PlanId } from '../types';

export interface WaveCheckoutResult {
  checkoutSessionId: string;
  waveLaunchUrl: string;
  reference: string;
}

/** The API key and webhook secret never enter this browser module. */
export async function createWaveCheckout(
  plan: Extract<PlanId, 'starter' | 'pro'>,
  reference: string,
  localIds?: { intentId: string; subscriptionRequestId: string }
): Promise<WaveCheckoutResult> {
  if (CASH_ONLY_PAYMENTS) {
    throw new Error('Le Checkout Wave est désactivé en mode espèces. Demandez une référence au webmaster.');
  }
  if (!supabase) {
    throw new Error('Wave Business est disponible après configuration du backend Supabase.');
  }
  const { data, error } = await supabase.functions.invoke('wave-checkout', {
    body: {
      plan,
      reference,
      ...(localIds
        ? { localId: localIds.intentId, subscriptionRequestId: localIds.subscriptionRequestId }
        : {}),
    },
  });
  if (error) {
    const message =
      typeof data === 'object' && data && 'error' in data && typeof data.error === 'string'
        ? data.error
        : error.message;
    throw new Error(message || 'Le Checkout Wave est indisponible.');
  }
  const result = data as Partial<WaveCheckoutResult> | null;
  if (!result?.waveLaunchUrl || !result.checkoutSessionId) {
    throw new Error('Wave n’a pas retourné de lien de paiement valide.');
  }
  try {
    const launchUrl = new URL(result.waveLaunchUrl);
    if (launchUrl.protocol !== 'https:') {
      throw new Error('Le lien de paiement Wave doit utiliser HTTPS.');
    }
  } catch {
    throw new Error('Wave n’a pas retourné de lien de paiement HTTPS valide.');
  }
  return result as WaveCheckoutResult;
}

export async function sendManagerInviteEmail(input: {
  email: string;
  stationId: string;
  inviteToken: string;
  localId?: string;
  role: 'manager' | 'cashier';
  permissions: ManagerPermissions;
}): Promise<{ inviteLink?: string }> {
  if (!supabase) return {};
  const { data, error } = await supabase.functions.invoke('manager-invite', { body: input });
  if (error) throw new Error(error.message || 'Impossible d’envoyer l’invitation email.');
  return (data ?? {}) as { inviteLink?: string };
}

export async function requestManagerMagicLink(email: string, inviteToken: string): Promise<void> {
  if (!supabase) throw new Error('La connexion magic link nécessite Supabase Auth.');
  // The server validates the pending invitation and its recipient before
  // asking Supabase Auth to send a magic link. No password is stored locally.
  const { data, error } = await supabase.functions.invoke('manager-invite', {
    body: { mode: 'request', email: email.trim().toLowerCase(), inviteToken },
  });
  if (error) {
    const message =
      typeof data === 'object' && data && 'error' in data && typeof data.error === 'string'
        ? data.error
        : error.message;
    throw new Error(message || 'Impossible d’envoyer le magic link.');
  }
}

export async function acceptManagerInvite(inviteToken: string): Promise<void> {
  if (!supabase) throw new Error('L’acceptation Supabase nécessite une session authentifiée.');
  const { error } = await supabase.rpc('accept_manager_invite', { p_token: inviteToken });
  if (error) throw new Error(error.message);
}
