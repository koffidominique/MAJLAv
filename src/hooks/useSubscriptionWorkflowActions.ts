import { useState, useRef } from 'react';
import {
  confirmCashPaymentAndIssue,
  redeemCashSubscriptionReference,
  rejectCashSubscriptionRequest,
  requestCashSubscription,
  reviewNonCashSubscriptionRequest,
  revokeCashSubscriptionReference,
  transmitCashReference,
} from '../store/cashSubscriptionRepository';
import {
  isCashSubscriptionRequest,
  normalizeCashReference,
} from '../lib/cashSubscriptionUtils';
import { createWaveCheckout } from '../lib/wave';
import { isSupabaseConfigured } from '../lib/supabase';
import { isUuid } from '../store/entityMapper';
import { fetchSupabaseDatabase } from '../store/supabaseRepository';
import { generateId } from '../utils/format';
import { CASH_ONLY_PAYMENTS, PLANS } from '../constants';
import type {
  CashReferenceTransmissionChannel,
  ERPDatabase,
  PlanId,
  UserAccount,
} from '../types';
import type { AppPermissions } from '../lib/permissions';
import type { PaidPlan } from '../lib/cashSubscriptionUtils';
import type { AppActions, FireToast } from './appDeps';
import type {
  MergeRemoteDatabase,
  ReplaceDatabaseWithoutQueue,
} from './useDatabaseSyncBridge';
import type { useOfflineSync } from './useOfflineSync';
import { useAlertDialog } from '../components/ui/AlertDialogProvider';

/**
 * Subscription workflow: owner cash/Wave requests plus the webmaster
 * review lifecycle (reject, issue, transmit, revoke) and request deletion.
 */
export interface SubscriptionWorkflowActionsDeps {
  db: ERPDatabase;
  currentUser: UserAccount | null;
  selectedStationId: string;
  permissions: AppPermissions;
  offlineSync: Pick<ReturnType<typeof useOfflineSync>, 'isOnline' | 'syncNow'>;
  mergeRemoteDatabase: MergeRemoteDatabase;
  replaceDatabaseWithoutQueue: ReplaceDatabaseWithoutQueue;
  updateSaas: AppActions['updateSaas'];
  refreshCashWorkflow: () => Promise<void>;
  fireToast: FireToast;
}

export function useSubscriptionWorkflowActions(
  deps: SubscriptionWorkflowActionsDeps
) {
  const { confirm } = useAlertDialog();
  const {
    db,
    currentUser,
    selectedStationId,
    permissions,
    offlineSync,
    mergeRemoteDatabase,
    replaceDatabaseWithoutQueue,
    updateSaas,
    refreshCashWorkflow,
    fireToast,
  } = deps;
  const [cashPlan, setCashPlan] = useState<PaidPlan | null>(null);
  const cashRequestLocalIdRef = useRef<{
    ownerId: string;
    plan: PaidPlan;
    localId: string;
  } | null>(null);

  const openCashConfirmation = (requestedPlan: PaidPlan) => {
    const previous = cashRequestLocalIdRef.current;
    const previousRequest = previous
      ? db.subscriptionRequests.find((request) => request.localId === previous.localId)
      : undefined;
    if (!previous
      || previous.ownerId !== currentUser?.id
      || previous.plan !== requestedPlan
      || (previousRequest && previousRequest.status !== 'pending')) {
      cashRequestLocalIdRef.current = {
        ownerId: currentUser?.id ?? '',
        plan: requestedPlan,
        localId: generateId('req'),
      };
    }
    setCashPlan(requestedPlan);
  };

  const handleConfirmCashSubscription = async (requestedPlan: PaidPlan): Promise<void> => {
    if (!currentUser) throw new Error('Session expirée. Reconnectez-vous.');
    if (currentUser.role !== 'owner') throw new Error('Seul un compte owner peut demander un abonnement espèces.');
    if (!isSupabaseConfigured) {
      throw new Error('L’envoi au webmaster nécessite Supabase Auth. Aucune demande locale n’a été activée.');
    }
    if (!isUuid(currentUser.id)) {
      throw new Error('Le profil Supabase est introuvable. Reconnectez-vous avant de demander une souscription.');
    }
    const previous = cashRequestLocalIdRef.current;
    const localId = previous?.ownerId === currentUser.id && previous.plan === requestedPlan
      ? previous.localId
      : generateId('req');
    cashRequestLocalIdRef.current = { ownerId: currentUser.id, plan: requestedPlan, localId };
    const existingPending = db.subscriptionRequests.find((request) =>
      request.userId === currentUser.id
      && request.requestedPlan === requestedPlan
      && request.status === 'pending'
      && isCashSubscriptionRequest(request)
    );
    if (existingPending) {
      if (offlineSync.isOnline) await offlineSync.syncNow(true).catch(() => undefined);
      fireToast(
        'Demande déjà en attente',
        'Une demande espèces pour ce plan existe déjà. Elle sera synchronisée sans doublon.',
        'info',
      );
      return;
    }
    if (!offlineSync.isOnline) {
      const now = new Date().toISOString();
      const station = db.stations.find((item) => item.id === selectedStationId && item.ownerId === currentUser.id)
        ?? db.stations.find((item) => item.ownerId === currentUser.id);
      updateSaas((saas) => ({
        ...saas,
        subscriptionRequests: [{
          id: localId,
          localId,
          userId: currentUser.id,
          ownerName: currentUser.fullName,
          stationName: station?.name ?? 'Station non renseignée',
          city: station ? `${station.city} · ${station.commune}` : currentUser.city,
          phone: station?.phone || currentUser.phone,
          currentPlan: currentUser.plan,
          requestedPlan,
          amount: PLANS[requestedPlan].priceMonthly,
          paymentMethod: 'cash',
          paymentReference: `CSH-${localId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}`,
          provider: 'cash',
          status: 'pending',
          createdAt: now,
          updatedAt: now,
        }, ...saas.subscriptionRequests],
      }));
      fireToast(
        'Demande enregistrée hors ligne',
        'Le chat privé avec le super admin sera créé au retour de connexion. Le plan reste en attente.',
        'info'
      );
      return;
    }
    const result = await requestCashSubscription(requestedPlan, localId);
    try {
      await refreshCashWorkflow();
    } catch {
      // The RPC committed the request. Realtime/manual sync will reconcile if the read fails.
    }
    fireToast(
      result.duplicate ? 'Demande déjà envoyée' : 'Demande envoyée et chat privé créé',
      `Référence de suivi ${result.paymentReference}. Échangez avec le super admin dans Support ; le plan reste en attente.`,
      'success'
    );
  };

  const handleRedeemCashReference = async (value: string): Promise<{ duplicate: boolean }> => {
    if (!currentUser) throw new Error('Session expirée. Reconnectez-vous.');
    if (currentUser.role !== 'owner' || currentUser.status !== 'active') {
      throw new Error('Votre compte owner doit être actif pour utiliser une référence.');
    }
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      throw new Error('La validation de la référence nécessite une connexion internet. Aucun plan local n’a été activé.');
    }
    const result = await redeemCashSubscriptionReference(normalizeCashReference(value));
    // The RPC only returns a duplicate while the original activation is still
    // active, so reconciling the snapshot is safe even after a lost response.
    replaceDatabaseWithoutQueue((previous) => ({
      ...previous,
      users: previous.users.map((user) => user.id === currentUser.id
        ? { ...user, plan: result.plan, status: 'active' }
        : user),
      subscriptionRequests: previous.subscriptionRequests.map((request) => request.id === result.requestId
        ? { ...request, status: 'approved' as const, updatedAt: result.activatedAt }
        : request),
    }));
    try {
      await refreshCashWorkflow();
    } catch {
      // The activation response is authoritative; a later sync can reconcile the full snapshot.
    }
    fireToast(
      result.duplicate ? 'Référence déjà utilisée' : 'Souscription activée',
      result.duplicate
        ? 'Actualisez l’onglet Abonnement pour vérifier l’état du compte.'
        : `${PLANS[result.plan].name} et ses avantages sont maintenant disponibles.`,
      result.duplicate ? 'info' : 'success'
    );
    return { duplicate: result.duplicate };
  };

  const handleWaveCheckout = async (requestedPlan: Extract<PlanId, 'starter' | 'pro'>): Promise<string> => {
    if (CASH_ONLY_PAYMENTS) {
      throw new Error('Le Checkout Wave est désactivé en mode espèces. Demandez une référence au webmaster.');
    }
    if (!currentUser) throw new Error('Offre invalide.');
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      throw new Error('Le Checkout Wave nécessite une connexion et une session Supabase. Aucune activation locale n’a été effectuée.');
    }
    const requestId = generateId('req');
    const intentId = generateId('pay');
    const reference = `WV-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    let result;
    try {
      result = await createWaveCheckout(requestedPlan, reference, {
        intentId,
        subscriptionRequestId: requestId,
      });
    } catch (error) {
      // The server may have saved a pending intent before Wave rejected the
      // request. Reconcile it without inventing a local paid/pending record.
      void fetchSupabaseDatabase()
        .then((remote) => { if (remote) void mergeRemoteDatabase(remote); })
        .catch(() => undefined);
      fireToast('Checkout non créé', 'Aucun plan n’a été activé. Vérifiez la configuration Wave.', 'warning');
      throw error;
    }

    // Payment intents and subscription requests are server-owned. Reconcile
    // their real UUIDs instead of queueing a second local create/update.
    try {
      const remote = await fetchSupabaseDatabase();
      if (remote) await mergeRemoteDatabase(remote);
    } catch {
      // The launch URL is still valid; Realtime/manual sync will reconcile.
    }
    fireToast('Checkout Wave créé', 'Finalisez le paiement dans Wave ; l’activation attend le webhook.', 'info');
    return result.waveLaunchUrl;
  };

  async function handleRejectSubscriptionRequest(requestId: string, note: string): Promise<void> {
    const request = db.subscriptionRequests.find((item) => item.id === requestId);
    if (!request) throw new Error('Demande introuvable.');
    const isCash = isCashSubscriptionRequest(request);
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      if (isCash) throw new Error('Le refus espèces nécessite une connexion et une session webmaster.');
      // Local demo mode never activates a plan; it only preserves the old non-cash review behavior.
      updateSaas((saas) => ({
        ...saas,
        subscriptionRequests: saas.subscriptionRequests.map((item) => item.id === requestId
          ? { ...item, status: 'rejected', adminNote: note, reviewedAt: new Date().toISOString() }
          : item),
      }));
      fireToast('Demande refusée', 'Le client pourra soumettre une nouvelle demande.', 'warning');
      return;
    }
    try {
      if (isCash) await rejectCashSubscriptionRequest(requestId, note);
      else await reviewNonCashSubscriptionRequest(requestId, 'rejected', note);
      replaceDatabaseWithoutQueue((previous) => ({
        ...previous,
        subscriptionRequests: previous.subscriptionRequests.map((item) => item.id === requestId
          ? { ...item, status: 'rejected', adminNote: note, reviewedAt: new Date().toISOString() }
          : item),
      }));
      try { await refreshCashWorkflow(); } catch { /* Realtime will reconcile. */ }
      fireToast('Demande refusée', 'Le owner a été informé et aucune référence ne reste active.', 'warning');
    } catch (error) {
      fireToast('Action non effectuée', error instanceof Error ? error.message : 'La demande n’a pas pu être refusée.', 'warning');
      throw error;
    }
  };

  async function handleIssueCashReference(requestId: string, note: string): Promise<void> {
    if (currentUser?.role !== 'super_admin') throw new Error('Accès réservé au webmaster.');
    const request = db.subscriptionRequests.find((item) => item.id === requestId);
    if (!request || !isCashSubscriptionRequest(request)) throw new Error('Demande espèces introuvable.');
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      throw new Error('L’émission de la référence nécessite une connexion et une session webmaster.');
    }
    try {
      const result = await confirmCashPaymentAndIssue(requestId, note);
      replaceDatabaseWithoutQueue((previous) => ({
        ...previous,
        subscriptionRequests: previous.subscriptionRequests.map((item) => item.id === requestId
          ? { ...item, reviewedAt: new Date().toISOString(), adminNote: note || item.adminNote }
          : item),
      }));
      try { await refreshCashWorkflow(); } catch { /* Realtime/manual sync will reconcile. */ }
      fireToast(
        result.duplicate ? 'Référence déjà active' : 'Encaissement confirmé, référence protégée',
        result.deliveryStatus === 'communicated'
          ? 'La transmission provider existe déjà. Le plan reste en attente de la saisie Owner.'
          : 'Le code n’est pas affiché dans React. Choisissez SMS, WhatsApp ou e-mail pour le transmettre.',
        'success'
      );
    } catch (error) {
      fireToast('Référence non émise', error instanceof Error ? error.message : 'Impossible d’émettre la référence.', 'warning');
      throw error;
    }
  };

  async function handleTransmitCashReference(
    requestId: string,
    channel: CashReferenceTransmissionChannel,
  ): Promise<void> {
    if (currentUser?.role !== 'super_admin') throw new Error('Accès réservé au webmaster.');
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      throw new Error('La transmission nécessite une connexion et une session webmaster.');
    }
    await transmitCashReference(requestId, channel);
    try { await refreshCashWorkflow(); } catch { /* Realtime/manual sync will reconcile. */ }
    fireToast('Transmission confirmée par le provider', 'Le statut a été enregistré sans journaliser le code.', 'success');
  }

  async function handleRevokeCashReference(referenceId: string): Promise<void> {
    if (currentUser?.role !== 'super_admin') throw new Error('Accès réservé au webmaster.');
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      throw new Error('La révocation nécessite une connexion et une session webmaster.');
    }
    try {
      await revokeCashSubscriptionReference(referenceId);
      try { await refreshCashWorkflow(); } catch { /* Realtime/manual sync will reconcile. */ }
      fireToast('Référence révoquée', 'Le owner doit demander une nouvelle référence.', 'warning');
    } catch (error) {
      fireToast('Révocation non effectuée', error instanceof Error ? error.message : 'Impossible de révoquer la référence.', 'warning');
      throw error;
    }
  }

  const handleDeleteSubscriptionRequest = async (requestId: string) => {
    const request = db.subscriptionRequests.find((item) => item.id === requestId);
    if (!request || !permissions.canManageStations) return;
    if (isCashSubscriptionRequest(request)) {
      fireToast('Demande espèces protégée', 'Le webmaster gère son cycle de validation ; aucun historique local n’est supprimé.', 'info');
      return;
    }
    if (!await confirm({
      title: 'Supprimer cette demande ?',
      description: 'La demande d’abonnement sera retirée de l’historique de la station.',
      confirmLabel: 'Supprimer la demande',
      variant: 'destructive',
    })) return;
    updateSaas((saas) => ({
      ...saas,
      subscriptionRequests: saas.subscriptionRequests.filter((item) => item.id !== requestId),
    }));
    fireToast('Demande supprimée', request.paymentReference, 'info');
  };

  return {
    cashPlan,
    setCashPlan,
    openCashConfirmation,
    handleConfirmCashSubscription,
    handleRedeemCashReference,
    handleWaveCheckout,
    handleDeleteSubscriptionRequest,
    handleRejectSubscriptionRequest,
    handleIssueCashReference,
    handleTransmitCashReference,
    handleRevokeCashReference,
  };
}
