import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { CashSubscriptionReference, SubscriptionMessage, SubscriptionRequest, UserAccount } from '../types';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  fetchCashSubscriptionReferences,
  fetchSubscriptionMessages,
} from '../store/cashSubscriptionRepository';
import type { AppState } from '../store/app/types';
import { useServerQuery } from './useServerQuery';

interface SubscriptionWorkflowQueriesDeps {
  currentUserId: string | null;
  currentUser: UserAccount | null;
  isOnline: boolean;
  subscriptionRequests: SubscriptionRequest[];
  setSelectedOffer: (offer: AppState['saas']['selectedOffer']) => void;
}

interface SubscriptionWorkflowQueriesResult {
  subscriptionMessages: SubscriptionMessage[];
  cashReferences: CashSubscriptionReference[];
}

/**
 * Boîte de réception (messages + références) du workflow d'abonnement,
 * invalidation sur changements Realtime, et sélection d'offre par défaut
 * selon le plan courant.
 */
export function useSubscriptionWorkflowQueries({
  currentUserId,
  currentUser,
  isOnline,
  subscriptionRequests,
  setSelectedOffer,
}: SubscriptionWorkflowQueriesDeps): SubscriptionWorkflowQueriesResult {
  const queryClient = useQueryClient();
  const cashWorkflowQueriesEnabled = isSupabaseConfigured && isOnline && Boolean(currentUserId);
  const canReadCashMessages = currentUser?.role === 'owner' || currentUser?.role === 'super_admin';
  const subscriptionMessagesQuery = useServerQuery<SubscriptionMessage[]>({
    queryKey: ['cash-subscription-messages', currentUserId],
    queryFn: fetchSubscriptionMessages,
    enabled: cashWorkflowQueriesEnabled && canReadCashMessages,
  });
  const cashReferencesQuery = useServerQuery<CashSubscriptionReference[]>({
    queryKey: ['cash-subscription-references', currentUserId],
    queryFn: fetchCashSubscriptionReferences,
    enabled: cashWorkflowQueriesEnabled && currentUser?.role === 'super_admin',
  });
  const subscriptionMessages = subscriptionMessagesQuery.data ?? [];
  const cashReferences = cashReferencesQuery.data ?? [];

  // Realtime request changes should also refresh the durable workflow inbox/reference list.
  useEffect(() => {
    if (!cashWorkflowQueriesEnabled || !currentUserId) return;
    if (canReadCashMessages) {
      void queryClient.invalidateQueries({ queryKey: ['cash-subscription-messages', currentUserId] });
    }
    if (currentUser?.role === 'super_admin') {
      void queryClient.invalidateQueries({ queryKey: ['cash-subscription-references', currentUserId] });
    }
  }, [cashWorkflowQueriesEnabled, canReadCashMessages, currentUserId, currentUser?.role, subscriptionRequests, queryClient]);

  useEffect(() => {
    if (currentUser?.plan === 'pro') setSelectedOffer('starter');
    if (currentUser?.plan === 'starter') setSelectedOffer('pro');
  }, [currentUser?.plan]);

  return { subscriptionMessages, cashReferences };
}
