import { isUuid } from '../store/entityMapper';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  fetchSupabaseDatabase,
  saveOnboardingToSupabase,
} from '../store/supabaseRepository';
import { generateId, sanitizeText } from '../utils/format';
import { CASH_ONLY_PAYMENTS, PLANS } from '../constants';
import type { ERPDatabase, UserAccount } from '../types';
import type { OnboardingSubmission } from '../components/OnboardingWizard';
import type { AppActions, FireToast } from './appDeps';
import type { OwnerTab } from '../router';
import type { MergeRemoteDatabase, ReplaceDatabaseWithoutQueue } from './useDatabaseSyncBridge';
import type { useOfflineSync } from './useOfflineSync';

/** Onboarding wizard completion: remote save + local fallback reconciliation. */
export interface OnboardingActionDeps {
  currentUser: UserAccount | null;
  offlineSync: Pick<ReturnType<typeof useOfflineSync>, 'isOnline'>;
  mergeRemoteDatabase: MergeRemoteDatabase;
  replaceDatabaseWithoutQueue: ReplaceDatabaseWithoutQueue;
  setDb: AppActions['setDb'];
  setSelectedStationId: AppActions['setSelectedStationId'];
  setActiveTab: (tab: OwnerTab) => void;
  fireToast: FireToast;
}

export function useOnboardingAction(deps: OnboardingActionDeps) {
  const {
    currentUser,
    offlineSync,
    mergeRemoteDatabase,
    replaceDatabaseWithoutQueue,
    setDb,
    setSelectedStationId,
    setActiveTab,
    fireToast,
  } = deps;
  const handleCompleteOnboarding = async (data: OnboardingSubmission) => {
    if (!currentUser) return { ok: false, error: 'Session expirée.' };
    if (currentUser.role === 'owner' && currentUser.plan === 'free_trial' && data.payment) {
      return {
        ok: false,
        error: 'Le plan gratuit est obligatoire pendant l’onboarding. Vous pourrez choisir un plan payant depuis Abonnement après la configuration.',
      };
    }
    const nowIso = new Date().toISOString();

    const starterTasks: Array<{
      title: string;
      description: string;
      kind: 'urgent' | 'routine';
      icon: 'droplets' | 'clock' | 'users' | 'shield' | 'wallet' | 'wrench' | 'sparkles' | 'package';
    }> = [
      {
        title: 'Vérifier la pression d’eau et la cuve',
        description: 'Contrôle obligatoire avant l’ouverture des premières baies.',
        kind: 'urgent',
        icon: 'droplets',
      },
      {
        title: 'Tester les terminaux Wave & Orange Money',
        description: 'Valider la réception des paiements digitaux.',
        kind: 'urgent',
        icon: 'wallet',
      },
      {
        title: 'Brief matinal avec les laveurs',
        description: 'Répartir les équipes sur les baies et rappeler les standards qualité.',
        kind: 'routine',
        icon: 'users',
      },
      {
        title: 'Inventaire rapide shampoing & microfibres',
        description: 'Vérifier le niveau des produits pour la journée.',
        kind: 'routine',
        icon: 'package',
      },
    ];

    const remoteSaved = isSupabaseConfigured && offlineSync.isOnline && isUuid(currentUser.id)
      ? await saveOnboardingToSupabase({
          userId: currentUser.id,
          currentPlan: currentUser.plan,
          fullName: currentUser.fullName,
          phone: sanitizeText(data.station.phone, 30),
          city: data.station.city,
          station: {
            ...data.station,
            name: sanitizeText(data.station.name, 100),
            phone: sanitizeText(data.station.phone, 30),
            openingHours: sanitizeText(data.station.openingHours, 40),
            managerName: sanitizeText(data.station.managerName, 100),
            managerPhone: sanitizeText(data.station.managerPhone, 30),
          },
          bays: data.bays,
          washers: data.washers.map((washer) => ({
            ...washer,
            fullName: sanitizeText(washer.fullName, 100),
            phone: sanitizeText(washer.phone, 30),
          })),
          tasks: starterTasks,
          ...(data.payment ? {
            subscriptionRequest: {
              requestedPlan: data.payment.requestedPlan,
              amount: PLANS[data.payment.requestedPlan].priceMonthly,
              paymentMethod: CASH_ONLY_PAYMENTS ? 'cash' as const : data.payment.paymentMethod,
              paymentReference: sanitizeText(
                data.payment.paymentReference || `CSH-ONBOARDING-${currentUser.id}`,
                120,
              ),
            },
          } : {}),
        })
      : null;
    if (remoteSaved && 'error' in remoteSaved) {
      return { ok: false, error: remoteSaved.error };
    }
    const remoteOnboarding = remoteSaved && !('error' in remoteSaved) ? remoteSaved : null;

    if (remoteOnboarding) {
      try {
        // The RPC may have committed before a lost response. Prefer the
        // authoritative remote snapshot on both the first call and a retry;
        // appending the returned IDs to an existing snapshot would duplicate
        // the station, its children, or the subscription request.
        const remote = await fetchSupabaseDatabase();
        if (remote?.stations?.some((station) => station.id === remoteOnboarding.stationId)) {
          await mergeRemoteDatabase(remote);
          setSelectedStationId(remoteOnboarding.stationId);
          setActiveTab('dashboard');
          fireToast(
            `Station ${data.station.name} prête !`,
            `${data.bays.length} baies et ${data.washers.length} laveur(s) configurés.`,
            'upgrade'
          );
          return { ok: true };
        }
      } catch {
        // Fall back to the returned IDs below if the reconciliation read fails.
      }
    }

    const stationId = remoteOnboarding?.stationId ?? generateId('st');
    const bayIds = remoteOnboarding ? remoteOnboarding.bayIds : data.bays.map(() => generateId('bay'));
    const washerIds = remoteOnboarding ? remoteOnboarding.washerIds : data.washers.map(() => generateId('wsh'));
    const taskIds = remoteOnboarding ? remoteOnboarding.taskIds : starterTasks.map(() => generateId('tsk'));
    const applyOnboarding = (updater: (previous: ERPDatabase) => ERPDatabase) => {
      if (remoteOnboarding) replaceDatabaseWithoutQueue(updater);
      else setDb(updater);
    };

    applyOnboarding((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === currentUser.id
          ? {
              ...u,
              city: data.station.city,
              phone: sanitizeText(data.station.phone, 30),
              onboardingCompleted: true,
            }
          : u
      ),
      stations: [
        ...prev.stations,
        {
          id: stationId,
          ownerId: currentUser.id,
          name: sanitizeText(data.station.name, 100),
          city: data.station.city,
          commune: data.station.commune,
          phone: sanitizeText(data.station.phone, 30),
          openingHours: sanitizeText(data.station.openingHours, 40),
          managerName: sanitizeText(data.station.managerName, 100),
          managerPhone: sanitizeText(data.station.managerPhone, 30),
          commissionRate: data.station.commissionRate,
          createdAt: nowIso,
        },
      ],
      bays: [
        ...prev.bays,
        ...data.bays.map((b, idx) => ({
          id: bayIds[idx]!,
          stationId,
          number: b.number,
          name: b.name,
          type: b.type,
          status: 'available' as const,
          assignedWasherIds: [],
          estimatedMinutes: b.estimatedMinutes,
        })),
      ],
      washers: [
        ...prev.washers,
        ...data.washers.map((w, idx) => ({
          id: washerIds[idx]!,
          stationId,
          fullName: sanitizeText(w.fullName, 100),
          phone: sanitizeText(w.phone, 30),
          specialty: w.specialty,
          status: 'disponible' as const,
          commissionPercent: w.commissionPercent,
          washesToday: 0,
          earnedToday: 0,
          hiredAt: nowIso,
        })),
      ],
      tasks: [
        ...prev.tasks,
        ...starterTasks.map((t, idx) => ({
          id: taskIds[idx]!,
          stationId,
          title: t.title,
          description: t.description,
          kind: t.kind,
          completed: false,
          icon: t.icon,
        })),
      ],
      subscriptionRequests: data.payment
        ? [
            {
              id: remoteOnboarding?.subscriptionRequestId ?? generateId('req'),
              localId: `onboarding-${currentUser.id}`,
              userId: currentUser.id,
              ownerName: currentUser.fullName,
              stationName: sanitizeText(data.station.name, 100),
              city: `${data.station.city} · ${data.station.commune}`,
              phone: sanitizeText(data.station.phone, 30),
              currentPlan: currentUser.plan,
              requestedPlan: data.payment.requestedPlan,
              amount: PLANS[data.payment.requestedPlan].priceMonthly,
              paymentMethod: CASH_ONLY_PAYMENTS ? 'cash' : data.payment.paymentMethod,
              paymentReference: sanitizeText(
                data.payment.paymentReference || `CSH-ONBOARDING-${currentUser.id}`,
                120,
              ),
              provider: CASH_ONLY_PAYMENTS ? 'cash' : 'manual',
              status: 'pending',
              createdAt: nowIso,
            },
            ...prev.subscriptionRequests,
          ]
        : prev.subscriptionRequests,
    }));

    setSelectedStationId(stationId);
    setActiveTab('dashboard');
    fireToast(
      `Station ${data.station.name} prête !`,
      `${data.bays.length} baies et ${data.washers.length} laveur(s) configurés.`,
      'upgrade'
    );
    return { ok: true };
  };

  return { handleCompleteOnboarding };
}
