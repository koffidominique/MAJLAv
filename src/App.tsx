import { useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  LayoutDashboard,
  CarFront,
  ReceiptText,
  Award,
  Users,
  Wallet,
  CreditCard,
  LifeBuoy,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  Plus,
  WifiOff,
} from 'lucide-react';
import type {
  AccountStatus,
  Bay,
  BayStatus,
  ERPDatabase,
  InventoryItem,
  PaymentMethod,
  PlanId,
  PowerUpEvent,
  SupportPriority,
  SupportStatus,
  TicketStatus,
  VehicleType,
  WashFormulaId,
} from './types';
import {
  ADMIN_AVATAR_IMAGE,
  OWNER_AVATAR_IMAGE,
  PLANS,
  WASH_FORMULAS,
  computeWashPrice,
} from './constants';
import { loadDatabase, loadSessionUserId, saveSessionUserId } from './store/erpStore';
import {
  hydrateOfflineDatabase,
  saveDatabaseToIDB,
  saveSessionToIDB,
} from './store/offlineDb';
import { useOfflineSync } from './hooks/useOfflineSync';
import { isSupabaseConfigured } from './lib/supabase';
import {
  fetchSupabaseDatabase,
  getSupabaseSessionUserId,
  requestPasswordResetSupabase,
  saveOnboardingToSupabase,
  signInWithSupabase,
  signOutFromSupabase,
  signUpWithSupabase,
  updateProfilePlanSupabase,
  updateProfileStatusSupabase,
} from './store/supabaseRepository';
import { generateId, sanitizeText, simpleHash } from './utils/format';
import { AuthScreen, type RegisterPayload } from './components/AuthScreen';
import { OnboardingWizard, type OnboardingSubmission } from './components/OnboardingWizard';
import { WebmasterGate } from './components/WebmasterGate';
import { TrialCountdownBar } from './components/TrialCountdownBar';
import { DashboardView } from './components/DashboardView';
import { BaysView } from './components/BaysView';
import { TicketsView } from './components/TicketsView';
import { LoyaltyView } from './components/LoyaltyView';
import { NewTicketModal } from './components/NewTicketModal';
import { TeamView } from './components/TeamView';
import { FinanceStockView } from './components/FinanceStockView';
import { SubscriptionView } from './components/SubscriptionView';
import { SupportView } from './components/SupportView';
import { SuperAdminView } from './components/SuperAdminView';
import { PowerUpToast } from './components/PowerUpToast';
import { UrgentTasksStack } from './components/UrgentTasksStack';
import { OfflineSyncPanel } from './components/OfflineSyncPanel';
import { MobileBottomNav } from './components/MobileBottomNav';
import { PWAInstallButton } from './components/PWAInstallButton';
import { MOTION_SPRING, PageStage } from './components/MotionPrimitives';

type OwnerTab = 'dashboard' | 'bays' | 'tickets' | 'loyalty' | 'team' | 'finance' | 'subscription' | 'support';

function checkIsWebmasterHash(): boolean {
  return window.location.hash === '#/webmaster' || window.location.hash === '#webmaster';
}

function normalizePlateKey(plate: string): string {
  return plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function formatCleanPlate(plate: string): string {
  return plate.trim().toUpperCase().replace(/\s+/g, ' ');
}

export default function App() {
  const [db, setDb] = useState<ERPDatabase>(() => loadDatabase());
  const [idbHydrated, setIdbHydrated] = useState<boolean>(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(() => loadSessionUserId());
  const [activeTab, setActiveTab] = useState<OwnerTab>('dashboard');
  const [selectedStationId, setSelectedStationId] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [newTicketOpen, setNewTicketOpen] = useState(false);
  const [toast, setToast] = useState<PowerUpEvent | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isWebmasterRoute, setIsWebmasterRoute] = useState<boolean>(() => checkIsWebmasterHash());

  const fireToast = (label: string, sublabel: string, tone: PowerUpEvent['tone'] = 'success') => {
    setToast({ id: generateId('toast'), label, sublabel, tone });
  };

  const offlineSync = useOfflineSync({
    onSynced: (count) => {
      fireToast(
        'Connexion rétablie',
        `${count} opération${count > 1 ? 's' : ''} hors ligne synchronisée${count > 1 ? 's' : ''}.`,
        'success'
      );
    },
    onOffline: () => {
      fireToast(
        'Mode hors ligne activé',
        'Vos actions sont sauvegardées localement dans IndexedDB.',
        'warning'
      );
    },
  });

  // Listen for private #/webmaster URL navigation
  useEffect(() => {
    const onHashChange = () => setIsWebmasterRoute(checkIsWebmasterHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Hydrate primary offline store from IndexedDB on boot
  useEffect(() => {
    let cancelled = false;
    hydrateOfflineDatabase().then((res) => {
      if (cancelled) return;
      setDb(res.db);
      if (res.sessionUserId) {
        setCurrentUserId(res.sessionUserId);
      }
      offlineSync.setStorageEngine(res.engine);
      offlineSync.setIsPersistent(res.isPersistent);
      offlineSync.setLastSavedAt(res.meta.lastSavedAt);
      offlineSync.setLastSyncedAt(res.meta.lastSyncedAt);
      setIdbHydrated(true);
      void offlineSync.refreshQueue();
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Hydrate live data & active session from Supabase when online & configured
  useEffect(() => {
    if (!isSupabaseConfigured || !offlineSync.isOnline) return;
    let cancelled = false;
    (async () => {
      try {
        const remoteUserId = await getSupabaseSessionUserId();
        if (remoteUserId && !currentUserId && !cancelled) {
          setCurrentUserId(remoteUserId);
          saveSessionUserId(remoteUserId);
          void saveSessionToIDB(remoteUserId);
        }
        const remote = await fetchSupabaseDatabase();
        if (!remote || cancelled) return;
        setDb((prev) => ({
          ...prev,
          users: remote.users && remote.users.length > 0 ? remote.users : prev.users,
          stations: remote.stations ?? prev.stations,
          bays: remote.bays ?? prev.bays,
          washers: remote.washers ?? prev.washers,
          tickets: remote.tickets ?? prev.tickets,
          inventory: remote.inventory ?? prev.inventory,
          clients: remote.clients ?? prev.clients,
          tasks: remote.tasks ?? prev.tasks,
          subscriptionRequests: remote.subscriptionRequests ?? prev.subscriptionRequests,
          supportTickets: remote.supportTickets ?? prev.supportTickets,
        }));
      } catch {
        // Keep IndexedDB local cache gracefully if Supabase session isn't active yet
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentUserId, offlineSync.isOnline]);

  // Persist DB changes durably into IndexedDB (guarded until initial hydration completes)
  useEffect(() => {
    if (!idbHydrated) return;
    let cancelled = false;
    saveDatabaseToIDB(db).then((meta) => {
      if (!cancelled) {
        offlineSync.setLastSavedAt(meta.lastSavedAt);
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, idbHydrated]);

  // Live 1-second clock for 5-day trial countdown & bay timers
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Auto-dismiss power-up toast
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const currentUser = db.users.find((u) => u.id === currentUserId) ?? null;
  const userStations = currentUser
    ? db.stations.filter((s) => s.ownerId === currentUser.id)
    : [];
  const activeStation =
    userStations.find((s) => s.id === selectedStationId) ?? userStations[0] ?? null;

  // Public client login (Supabase Auth when configured, IndexedDB fallback otherwise)
  const handleLogin = async (email: string, password: string) => {
    if (isSupabaseConfigured && offlineSync.isOnline) {
      const authRes = await signInWithSupabase(email, password);
      if ('error' in authRes) {
        return { ok: false, error: 'Adresse e-mail ou mot de passe incorrect.' };
      }
      const remote = await fetchSupabaseDatabase().catch(() => null);
      const profile = remote?.users?.find((u) => u.id === authRes.userId);
      if (!profile || profile.role === 'super_admin') {
        await signOutFromSupabase();
        return { ok: false, error: 'Adresse e-mail ou mot de passe incorrect.' };
      }
      if (profile.status === 'suspended') {
        await signOutFromSupabase();
        return { ok: false, error: 'Ce compte a été suspendu. Contactez le support.' };
      }
      if (remote) {
        setDb((prev) => ({ ...prev, ...remote }));
      }
      setCurrentUserId(profile.id);
      saveSessionUserId(profile.id);
      void saveSessionToIDB(profile.id);
      setActiveTab('dashboard');
      setSelectedStationId('');
      window.location.hash = '';
      const needsOnb = !profile.onboardingCompleted || !remote?.stations?.some((s) => s.ownerId === profile.id);
      fireToast(
        `Bienvenue, ${profile.fullName}`,
        needsOnb ? 'Terminons la configuration de votre station.' : 'Connecté via Supabase.',
        'info'
      );
      return { ok: true };
    }

    const found = db.users.find(
      (u) => u.email.toLowerCase() === email.trim().toLowerCase()
    );
    if (!found || found.role === 'super_admin' || found.passwordHash !== simpleHash(password)) {
      return { ok: false, error: 'Adresse e-mail ou mot de passe incorrect.' };
    }
    if (found.status === 'pending_approval') {
      return {
        ok: false,
        error: 'Votre compte est en cours de vérification avant activation.',
      };
    }
    if (found.status === 'suspended') {
      return { ok: false, error: 'Ce compte a été suspendu. Contactez le support.' };
    }
    setCurrentUserId(found.id);
    saveSessionUserId(found.id);
    void saveSessionToIDB(found.id);
    setActiveTab('dashboard');
    setSelectedStationId('');
    window.location.hash = '';
    const needsOnb = !found.onboardingCompleted || !db.stations.some((s) => s.ownerId === found.id);
    fireToast(
      `Bienvenue, ${found.fullName}`,
      needsOnb ? 'Terminons la configuration de votre station.' : 'Votre espace de gestion est prêt.',
      'info'
    );
    return { ok: true };
  };

  // Restricted Webmaster login (#/webmaster only)
  const handleWebmasterLogin = async (email: string, password: string) => {
    if (isSupabaseConfigured) {
      const authRes = await signInWithSupabase(email, password);
      if ('error' in authRes) {
        return { ok: false, error: 'Identifiants webmaster invalides.' };
      }
      const remote = await fetchSupabaseDatabase().catch(() => null);
      const profile = remote?.users?.find((u) => u.id === authRes.userId);
      if (!profile || profile.role !== 'super_admin') {
        await signOutFromSupabase();
        return { ok: false, error: 'Accès réservé exclusivement au webmaster.' };
      }
      if (remote) {
        setDb((prev) => ({ ...prev, ...remote }));
      }
      setCurrentUserId(profile.id);
      saveSessionUserId(profile.id);
      void saveSessionToIDB(profile.id);
      fireToast('Espace Webmaster ouvert', 'Administration sécurisée des comptes clients.', 'upgrade');
      return { ok: true };
    }

    const found = db.users.find(
      (u) =>
        u.role === 'super_admin' &&
        u.email.toLowerCase() === email.trim().toLowerCase()
    );
    if (!found || found.passwordHash !== simpleHash(password)) {
      return { ok: false, error: 'Identifiants webmaster invalides.' };
    }
    setCurrentUserId(found.id);
    saveSessionUserId(found.id);
    void saveSessionToIDB(found.id);
    fireToast('Espace Webmaster ouvert', 'Administration sécurisée des comptes clients.', 'upgrade');
    return { ok: true };
  };

  const handleQuickLogin = (userId: string) => {
    const found = db.users.find((u) => u.id === userId);
    if (!found || found.role === 'super_admin') return;
    setCurrentUserId(found.id);
    saveSessionUserId(found.id);
    void saveSessionToIDB(found.id);
    setActiveTab('dashboard');
    setSelectedStationId('');
    fireToast(`Connecté : ${found.fullName}`, `Plan ${PLANS[found.plan].name}`, 'upgrade');
  };

  const handleLogout = () => {
    if (isSupabaseConfigured) {
      void signOutFromSupabase();
    }
    setCurrentUserId(null);
    saveSessionUserId(null);
    void saveSessionToIDB(null);
    setMobileMenuOpen(false);
    if (isWebmasterRoute) {
      window.location.hash = '';
    }
  };

  const handleRegister = async (payload: RegisterPayload) => {
    const cleanEmail = payload.email.trim().toLowerCase();
    const nowIso = new Date().toISOString();
    const trialEnds = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();

    if (isSupabaseConfigured && offlineSync.isOnline) {
      const res = await signUpWithSupabase({
        fullName: payload.fullName,
        email: cleanEmail,
        phone: payload.phone,
        password: payload.password,
        city: payload.city,
        requestedPlan: payload.requestedPlan,
      });
      if ('error' in res) {
        return { ok: false, error: res.error };
      }
      if (res.needsEmailConfirmation) {
        return { ok: true, needsEmailConfirmation: true };
      }
      const remote = await fetchSupabaseDatabase().catch(() => null);
      const localProfile = {
        id: res.userId,
        fullName: sanitizeText(payload.fullName, 100),
        email: cleanEmail,
        phone: sanitizeText(payload.phone, 30),
        passwordHash: '',
        role: 'owner' as const,
        plan: 'free_trial' as const,
        status: 'active' as const,
        trialStartsAt: nowIso,
        trialEndsAt: trialEnds,
        createdAt: nowIso,
        city: payload.city,
        onboardingCompleted: false,
      };
      setDb((prev) => {
        const mergedUsers = remote?.users && remote.users.length > 0 ? remote.users : prev.users;
        const hasUser = mergedUsers.some((u) => u.id === res.userId);
        return {
          ...prev,
          ...(remote ?? {}),
          users: hasUser ? mergedUsers : [...mergedUsers, localProfile],
        };
      });
      setCurrentUserId(res.userId);
      saveSessionUserId(res.userId);
      void saveSessionToIDB(res.userId);
      window.location.hash = '';
      fireToast('Compte créé !', 'Configurons votre station en 4 étapes rapides.', 'upgrade');
      return { ok: true };
    }

    const exists = db.users.some((u) => u.email.toLowerCase() === cleanEmail);
    if (exists) {
      return { ok: false, error: 'Un compte existe déjà avec cet e-mail.' };
    }

    const newUserId = generateId('usr');
    setDb((prev) => ({
      ...prev,
      users: [
        ...prev.users,
        {
          id: newUserId,
          fullName: sanitizeText(payload.fullName, 100),
          email: cleanEmail,
          phone: sanitizeText(payload.phone, 30),
          passwordHash: simpleHash(payload.password),
          role: 'owner',
          plan: 'free_trial',
          status: 'active',
          trialStartsAt: nowIso,
          trialEndsAt: trialEnds,
          createdAt: nowIso,
          city: payload.city,
          onboardingCompleted: false,
        },
      ],
    }));

    setCurrentUserId(newUserId);
    saveSessionUserId(newUserId);
    void saveSessionToIDB(newUserId);
    window.location.hash = '';
    fireToast('Compte créé !', 'Configurons votre station en 4 étapes rapides.', 'upgrade');
    return { ok: true };
  };

  const handleForgotPassword = async (email: string) => {
    if (isSupabaseConfigured && offlineSync.isOnline) {
      const res = await requestPasswordResetSupabase(email);
      if ('error' in res) return { ok: false, error: res.error };
      return { ok: true };
    }
    return { ok: true };
  };

  const handleCompleteOnboarding = async (data: OnboardingSubmission) => {
    if (!currentUser) return { ok: false, error: 'Session expirée.' };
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

    let stationId = generateId('st');
    let bayIds = data.bays.map(() => generateId('bay'));
    let washerIds = data.washers.map(() => generateId('wsh'));
    let taskIds = starterTasks.map(() => generateId('tsk'));

    if (isSupabaseConfigured && offlineSync.isOnline) {
      const res = await saveOnboardingToSupabase({
        userId: currentUser.id,
        fullName: currentUser.fullName,
        phone: data.station.phone,
        city: data.station.city,
        station: data.station,
        bays: data.bays,
        washers: data.washers,
        tasks: starterTasks,
        subscriptionRequest: data.payment
          ? {
              requestedPlan: data.payment.requestedPlan,
              amount: PLANS[data.payment.requestedPlan].priceMonthly,
              paymentMethod: data.payment.paymentMethod,
              paymentReference: data.payment.paymentReference,
            }
          : undefined,
      });
      if ('error' in res) {
        return { ok: false, error: res.error };
      }
      stationId = res.stationId;
      if (res.bayIds.length === data.bays.length) bayIds = res.bayIds;
      if (res.washerIds.length === data.washers.length) washerIds = res.washerIds;
      if (res.taskIds.length === starterTasks.length) taskIds = res.taskIds;
    }

    setDb((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === currentUser.id
          ? {
              ...u,
              city: data.station.city,
              phone: data.station.phone,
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
          id: bayIds[idx],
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
          id: washerIds[idx],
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
          id: taskIds[idx],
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
              id: generateId('req'),
              userId: currentUser.id,
              ownerName: currentUser.fullName,
              stationName: sanitizeText(data.station.name, 100),
              city: `${data.station.city} · ${data.station.commune}`,
              phone: sanitizeText(data.station.phone, 30),
              currentPlan: currentUser.plan,
              requestedPlan: data.payment.requestedPlan,
              amount: PLANS[data.payment.requestedPlan].priceMonthly,
              paymentMethod: data.payment.paymentMethod,
              paymentReference: data.payment.paymentReference,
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

  // Private Webmaster route gate (#/webmaster)
  if (isWebmasterRoute && (!currentUser || currentUser.role !== 'super_admin')) {
    return (
      <MotionConfig reducedMotion="user">
        <WebmasterGate
          onLogin={handleWebmasterLogin}
          onBackToClient={() => {
            window.location.hash = '';
          }}
        />
        <PowerUpToast event={toast} onDismiss={() => setToast(null)} />
      </MotionConfig>
    );
  }

  if (!currentUser) {
    return (
      <MotionConfig reducedMotion="user">
        <AuthScreen
          users={db.users}
          initialMode={window.location.hash.includes('login') ? 'login' : 'register'}
          onLogin={handleLogin}
          onQuickLogin={handleQuickLogin}
          onRegister={handleRegister}
          onForgotPassword={handleForgotPassword}
        />
        <PowerUpToast event={toast} onDismiss={() => setToast(null)} />
      </MotionConfig>
    );
  }

  // Strict workflow gate: no owner can reach the dashboard before completing onboarding and configuring a station
  const needsOnboarding =
    currentUser.role === 'owner' &&
    (!currentUser.onboardingCompleted || userStations.length === 0);

  if (needsOnboarding) {
    return (
      <MotionConfig reducedMotion="user">
        <OnboardingWizard
          user={currentUser}
          onComplete={handleCompleteOnboarding}
          onLogout={handleLogout}
        />
        <PowerUpToast event={toast} onDismiss={() => setToast(null)} />
      </MotionConfig>
    );
  }

  // WEBMASTER CONSOLE (strictly requires role === 'super_admin')
  if (currentUser.role === 'super_admin') {
    return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen canvas-futuristic flex">
          <aside className="hidden md:flex w-64 flex-col sidebar-obsidian text-white shrink-0">
          <div className="px-6 py-5 border-b border-white/10">
            <span className="font-display text-lg font-extrabold tracking-tight">LavePro CI</span>
            <p className="text-xs text-sky-300 mt-0.5">Espace Webmaster</p>
          </div>
          <nav className="flex-1 p-4 space-y-1">
            <div className="flex items-center gap-2.5 rounded-lg bg-white/10 px-3.5 py-2.5 text-sm font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-amber-300" />
              <span>Administration réseau</span>
            </div>
          </nav>
          <div className="p-4 border-t border-white/10 space-y-3">
            <div className="flex items-center gap-3">
              <img
                src={ADMIN_AVATAR_IMAGE}
                alt="Administrateur LavePro CI"
                referrerPolicy="no-referrer"
                className="h-9 w-9 rounded-full object-cover border border-white/20"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate">{currentUser.fullName}</p>
                <p className="text-[11px] text-slate-400 truncate">{currentUser.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
            >
              <LogOut className="h-3.5 w-3.5" />
              Déconnexion
            </button>
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0">
          <header className="md:hidden flex items-center justify-between px-4 py-3 bg-slate-900 text-white">
            <span className="font-display text-base font-extrabold">LavePro CI · Admin</span>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 rounded-md border border-white/20 px-2.5 py-1.5 text-xs font-medium"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sortir
            </button>
          </header>

          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
            <SuperAdminView
              users={db.users}
              stations={db.stations}
              requests={db.subscriptionRequests}
              supportTickets={db.supportTickets}
              nowMs={nowMs}
              onApproveRequest={(reqId, note) => {
                const req = db.subscriptionRequests.find((r) => r.id === reqId);
                if (!req) return;
                setDb((prev) => ({
                  ...prev,
                  subscriptionRequests: prev.subscriptionRequests.map((r) =>
                    r.id === reqId
                      ? { ...r, status: 'approved', adminNote: note, reviewedAt: new Date().toISOString() }
                      : r
                  ),
                  users: prev.users.map((u) =>
                    u.id === req.userId
                      ? { ...u, plan: req.requestedPlan, status: 'active' }
                      : u
                  ),
                }));
                fireToast(
                  `Plan ${PLANS[req.requestedPlan].name} activé !`,
                  `${req.ownerName} (${req.stationName}) a maintenant accès.`,
                  'upgrade'
                );
              }}
              onRejectRequest={(reqId, note) => {
                setDb((prev) => ({
                  ...prev,
                  subscriptionRequests: prev.subscriptionRequests.map((r) =>
                    r.id === reqId
                      ? { ...r, status: 'rejected', adminNote: note, reviewedAt: new Date().toISOString() }
                      : r
                  ),
                }));
                fireToast('Demande refusée', 'Le client pourra soumettre une nouvelle référence.', 'warning');
              }}
              onUpdateUserStatus={(userId, status: AccountStatus) => {
                if (isSupabaseConfigured) {
                  void updateProfileStatusSupabase(userId, status);
                }
                setDb((prev) => ({
                  ...prev,
                  users: prev.users.map((u) => (u.id === userId ? { ...u, status } : u)),
                }));
                fireToast(
                  status === 'active' ? 'Compte client activé' : 'Statut mis à jour',
                  status === 'active' ? 'Le propriétaire peut désormais se connecter.' : 'Compte suspendu.',
                  status === 'active' ? 'success' : 'warning'
                );
              }}
              onChangeUserPlan={(userId, plan: PlanId) => {
                if (isSupabaseConfigured) {
                  void updateProfilePlanSupabase(userId, plan);
                }
                setDb((prev) => ({
                  ...prev,
                  users: prev.users.map((u) => (u.id === userId ? { ...u, plan } : u)),
                }));
                fireToast(`Plan changé en ${PLANS[plan].name}`, 'Les quotas ont été mis à jour immédiatement.', 'info');
              }}
              onExtendTrial={(userId, days) => {
                setDb((prev) => ({
                  ...prev,
                  users: prev.users.map((u) => {
                    if (u.id !== userId) return u;
                    const base = u.trialEndsAt && new Date(u.trialEndsAt).getTime() > Date.now()
                      ? new Date(u.trialEndsAt).getTime()
                      : Date.now();
                    return {
                      ...u,
                      status: 'active',
                      trialEndsAt: new Date(base + days * 24 * 60 * 60 * 1000).toISOString(),
                    };
                  }),
                }));
                fireToast(`Essai prolongé de +${days} jours`, 'Le chronomètre a été mis à jour.', 'success');
              }}
              onReplySupport={(ticketId, body) => {
                const nowIso = new Date().toISOString();
                setDb((prev) => ({
                  ...prev,
                  supportTickets: prev.supportTickets.map((t) =>
                    t.id === ticketId
                      ? {
                          ...t,
                          status: t.status === 'open' ? 'in_progress' : t.status,
                          updatedAt: nowIso,
                          messages: [
                            ...t.messages,
                            {
                              id: generateId('msg'),
                              senderRole: 'super_admin',
                              senderName: currentUser.fullName,
                              body: sanitizeText(body, 1000),
                              createdAt: nowIso,
                            },
                          ],
                        }
                      : t
                  ),
                }));
                fireToast('Réponse envoyée', 'Le propriétaire de la station la verra immédiatement.', 'success');
              }}
              onUpdateSupportStatus={(ticketId, status: SupportStatus) => {
                setDb((prev) => ({
                  ...prev,
                  supportTickets: prev.supportTickets.map((t) =>
                    t.id === ticketId ? { ...t, status, updatedAt: new Date().toISOString() } : t
                  ),
                }));
                fireToast('Statut support mis à jour', status === 'resolved' ? 'Ticket marqué résolu.' : 'Ticket mis à jour.', 'info');
              }}
            />
          </main>
        </div>

        <PowerUpToast event={toast} onDismiss={() => setToast(null)} />
        </div>
      </MotionConfig>
    );
  }

  // OWNER ERP SHELL
  const plan = PLANS[currentUser.plan];
  const stationId = activeStation?.id ?? '';
  const stationBays = db.bays.filter((b) => b.stationId === stationId);
  const stationTickets = db.tickets.filter((t) => t.stationId === stationId);
  const stationWashers = db.washers.filter((w) => w.stationId === stationId);
  const stationInventory = db.inventory.filter((i) => i.stationId === stationId);
  const stationClients = db.clients.filter((c) => c.stationId === stationId);
  const stationTasks = db.tasks.filter((t) => t.stationId === stationId);
  const userRequests = db.subscriptionRequests.filter((r) => r.userId === currentUser.id);
  const userSupport = db.supportTickets.filter((t) => t.userId === currentUser.id);

  // Actions
  const handleCreateTicket = (input: {
    plateNumber: string;
    clientName: string;
    clientPhone: string;
    vehicleType: VehicleType;
    formulaId: WashFormulaId;
    paymentMethod: PaymentMethod;
    paid: boolean;
    bayId?: string;
    washerIds: string[];
    notes?: string;
  }) => {
    if (!activeStation) return;
    const formula = WASH_FORMULAS.find((f) => f.id === input.formulaId) ?? WASH_FORMULAS[1];
    const price = computeWashPrice(input.formulaId, input.vehicleType);
    const ticketNumber = `${activeStation.name.slice(0, 2).toUpperCase()}-${String(
      100 + db.tickets.length + 1
    )}`;
    const ticketId = generateId('tkt');
    const nowIso = new Date().toISOString();
    const startingNow = Boolean(input.bayId);

    setDb((prev) => ({
      ...prev,
      tickets: [
        {
          id: ticketId,
          ticketNumber,
          stationId: activeStation.id,
          plateNumber: input.plateNumber,
          clientName: sanitizeText(input.clientName, 80),
          clientPhone: sanitizeText(input.clientPhone, 30),
          vehicleType: input.vehicleType,
          formulaId: input.formulaId,
          formulaName: formula.name,
          price,
          paymentMethod: input.paymentMethod,
          paid: input.paid,
          status: startingNow ? 'washing' : 'waiting',
          bayId: input.bayId,
          washerIds: input.washerIds,
          notes: input.notes,
          createdAt: nowIso,
          startedAt: startingNow ? nowIso : undefined,
          estimatedMinutes: formula.estimatedMinutes,
        },
        ...prev.tickets,
      ],
      bays: input.bayId
        ? prev.bays.map((b) =>
            b.id === input.bayId
              ? {
                  ...b,
                  status: 'occupied',
                  currentTicketId: ticketId,
                  assignedWasherIds: input.washerIds,
                  startedAt: nowIso,
                  estimatedMinutes: formula.estimatedMinutes,
                }
              : b
          )
        : prev.bays,
      washers: startingNow
        ? prev.washers.map((w) =>
            input.washerIds.includes(w.id) ? { ...w, status: 'occupe' } : w
          )
        : prev.washers,
    }));

    void offlineSync.enqueueChange(
      'ticket',
      'create',
      `Ticket ${ticketNumber} · ${input.plateNumber}`,
      { id: ticketId, plateNumber: input.plateNumber, price, status: startingNow ? 'washing' : 'waiting' }
    );

    fireToast(
      `Ticket ${ticketNumber} créé`,
      startingNow
        ? `${input.plateNumber} envoyé en lavage immédiatement.`
        : `${input.plateNumber} ajouté en file d’attente.`,
      'success'
    );
  };

  const handleAssignTicketToBay = (bayId: string, ticketId: string, washerIds: string[]) => {
    const ticket = db.tickets.find((t) => t.id === ticketId);
    if (!ticket) return;
    const nowIso = new Date().toISOString();
    setDb((prev) => ({
      ...prev,
      bays: prev.bays.map((b) =>
        b.id === bayId
          ? {
              ...b,
              status: 'occupied',
              currentTicketId: ticketId,
              assignedWasherIds: washerIds,
              startedAt: nowIso,
              estimatedMinutes: ticket.estimatedMinutes,
            }
          : b
      ),
      tickets: prev.tickets.map((t) =>
        t.id === ticketId
          ? { ...t, bayId, washerIds, status: 'washing', startedAt: nowIso }
          : t
      ),
      washers: prev.washers.map((w) =>
        washerIds.includes(w.id) ? { ...w, status: 'occupe' } : w
      ),
    }));
    fireToast('Lavage démarré !', `${ticket.ticketNumber} · ${ticket.plateNumber} en baie.`, 'info');
  };

  const handleAdvanceBayStatus = (bayId: string, nextStatus: BayStatus | 'complete') => {
    const bay = db.bays.find((b) => b.id === bayId);
    if (!bay || !bay.currentTicketId) return;
    const ticket = db.tickets.find((t) => t.id === bay.currentTicketId);
    const nowIso = new Date().toISOString();

    if (nextStatus === 'complete') {
      const shareCount = Math.max(1, bay.assignedWasherIds.length);
      const isNewlyCompleted = Boolean(ticket && ticket.status !== 'completed');
      const matchedClient =
        isNewlyCompleted && ticket
          ? db.clients.find(
              (c) =>
                c.stationId === ticket.stationId &&
                normalizePlateKey(c.plateNumber) === normalizePlateKey(ticket.plateNumber)
            )
          : undefined;

      setDb((prev) => ({
        ...prev,
        bays: prev.bays.map((b) =>
          b.id === bayId
            ? { ...b, status: 'available', currentTicketId: undefined, assignedWasherIds: [], startedAt: undefined }
            : b
        ),
        tickets: prev.tickets.map((t) =>
          t.id === bay.currentTicketId
            ? { ...t, status: 'completed', paid: true, completedAt: nowIso }
            : t
        ),
        washers: prev.washers.map((w) => {
          if (!bay.assignedWasherIds.includes(w.id)) return w;
          const comm = ticket ? Math.round(((ticket.price * w.commissionPercent) / 100) / shareCount) : 0;
          return {
            ...w,
            status: 'disponible',
            washesToday: w.washesToday + 1,
            earnedToday: w.earnedToday + comm,
          };
        }),
        clients:
          matchedClient && ticket
            ? prev.clients.map((c) =>
                c.id === matchedClient.id
                  ? {
                      ...c,
                      washesCount: c.washesCount + 1,
                      totalSpent: c.totalSpent + ticket.price,
                      lastVisit: nowIso,
                    }
                  : c
              )
            : prev.clients,
      }));

      if (ticket) {
        void offlineSync.enqueueChange(
          'ticket',
          'update',
          `Clôture ${ticket.ticketNumber} · ${ticket.plateNumber}`,
          { id: ticket.id, status: 'completed', paid: true, completedAt: nowIso }
        );
      }
      if (matchedClient) {
        void offlineSync.enqueueChange(
          'loyalty',
          'update',
          `+1 fidélité · ${matchedClient.plateNumber}`,
          { id: matchedClient.id, washesCount: matchedClient.washesCount + 1, lastVisit: nowIso }
        );
      }

      if (matchedClient && matchedClient.washesCount + 1 >= matchedClient.freeWashThreshold) {
        fireToast(
          'Lavage gratuit débloqué !',
          `${matchedClient.plateNumber} a atteint ${matchedClient.washesCount + 1} visites.`,
          'upgrade'
        );
      } else {
        fireToast(
          'Baie libérée & ticket clôturé !',
          ticket
            ? matchedClient
              ? `${ticket.plateNumber} encaissé (+1 fidélité enregistré).`
              : `${ticket.plateNumber} encaissé et prêt.`
            : 'Véhicule livré.',
          'success'
        );
      }
    } else {
      setDb((prev) => ({
        ...prev,
        bays: prev.bays.map((b) => (b.id === bayId ? { ...b, status: nextStatus } : b)),
        tickets: prev.tickets.map((t) =>
          t.id === bay.currentTicketId ? { ...t, status: nextStatus === 'drying' ? 'drying' : 'washing' } : t
        ),
      }));
      fireToast('Passage en séchage & finition', 'Dernière étape avant remise au client.', 'info');
    }
  };

  const navItems: { id: OwnerTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
    { id: 'bays', label: 'Baies', icon: CarFront },
    { id: 'tickets', label: 'Tickets', icon: ReceiptText },
    { id: 'loyalty', label: 'Fidélité', icon: Award },
    { id: 'team', label: 'Laveurs & Gérant', icon: Users },
    { id: 'finance', label: 'Caisse & Stocks', icon: Wallet },
    { id: 'subscription', label: 'Abonnement', icon: CreditCard },
    { id: 'support', label: 'Support', icon: LifeBuoy },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen canvas-futuristic flex text-slate-900">
        {/* Desktop Obsidian Sidebar */}
        <aside className="hidden lg:flex w-64 flex-col sidebar-obsidian text-white shrink-0 no-print">
          <div className="px-6 py-5 border-b border-white/10">
            <span className="font-display text-lg font-extrabold tracking-tight">LavePro CI</span>
            <p className="text-xs text-sky-300 mt-0.5">Plan {plan.name}</p>
          </div>

          {/* Station switcher (multi-station Pro) */}
          {userStations.length > 0 && (
            <div className="px-4 pt-4">
              <label className="block text-[11px] font-medium text-slate-400 mb-1 px-1">
                Station active
              </label>
              <select
                value={stationId}
                onChange={(e) => setSelectedStationId(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-white/8 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-sky-400"
              >
                {userStations.map((st) => (
                  <option key={st.id} value={st.id} className="text-slate-900">
                    {st.name} · {st.commune}
                  </option>
                ))}
              </select>
            </div>
          )}

          <nav className="flex-1 p-4 space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  whileHover={{ x: 3 }}
                  whileTap={{ scale: 0.97 }}
                  transition={MOTION_SPRING}
                  onClick={() => setActiveTab(item.id)}
                  className={`relative w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    active ? 'text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="owner-active-nav"
                      transition={MOTION_SPRING}
                      className="absolute inset-0 rounded-xl bg-gradient-to-r from-sky-600 to-sky-500 shadow-lg shadow-sky-600/35 border border-sky-400/40"
                    />
                  )}
                  <Icon className="relative z-10 h-4 w-4 shrink-0" />
                  <span className="relative z-10 truncate">{item.label}</span>
                </motion.button>
              );
            })}
          </nav>

        <div className="p-4 border-t border-white/10 space-y-2.5">
          <div className="flex items-center gap-3 pb-1">
            <img
              src={OWNER_AVATAR_IMAGE}
              alt={currentUser.fullName}
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-full object-cover border border-white/20"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold truncate">{currentUser.fullName}</p>
              <p className="text-[11px] text-slate-400 truncate">{currentUser.city}</p>
            </div>
          </div>
          <PWAInstallButton variant="sidebar" />
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
          >
            <LogOut className="h-3.5 w-3.5" />
            Déconnexion
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 lg:hidden flex"
          >
            <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs" onClick={() => setMobileMenuOpen(false)} />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={MOTION_SPRING}
              className="relative z-10 w-72 max-w-[82vw] sidebar-obsidian text-white flex flex-col pt-safe pb-safe"
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
                <div>
                  <span className="font-display text-lg font-extrabold">LavePro CI</span>
                  <p className="text-[11px] text-sky-300">Plan {plan.name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Fermer le menu"
                  className="rounded-xl p-2 text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {userStations.length > 0 && (
                <div className="px-4 pt-3">
                  <label className="block text-[11px] font-medium text-slate-400 mb-1 px-1">
                    Station active
                  </label>
                  <select
                    value={stationId}
                    onChange={(e) => setSelectedStationId(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2.5 text-xs font-semibold text-white outline-none focus:border-sky-400"
                  >
                    {userStations.map((st) => (
                      <option key={st.id} value={st.id} className="text-slate-900">
                        {st.name} · {st.commune}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <nav className="flex-1 overflow-y-auto p-4 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-medium min-h-[46px] ${
                        active ? 'bg-sky-600 text-white shadow-md' : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {item.label}
                    </button>
                  );
                })}
              </nav>
              <div className="p-4 border-t border-white/10 space-y-2.5">
                <div className="flex items-center gap-3 pb-1">
                  <img
                    src={OWNER_AVATAR_IMAGE}
                    alt={currentUser.fullName}
                    referrerPolicy="no-referrer"
                    className="h-9 w-9 rounded-full object-cover border border-white/20"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{currentUser.fullName}</p>
                    <p className="text-[11px] text-slate-400 truncate">{currentUser.city}</p>
                  </div>
                </div>
                <PWAInstallButton variant="sidebar" />
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Déconnexion
                </button>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Glass Top Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 py-2.5 sm:py-3.5 pt-safe surface-glass no-print">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-xl p-2 text-slate-600 hover:bg-slate-100 min-h-[40px] min-w-[40px] inline-flex items-center justify-center"
              aria-label="Menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="hidden sm:block text-[11px] font-medium text-slate-500 truncate leading-none">
                {activeStation?.name ?? 'LavePro CI'}
              </p>
              <p className="text-sm font-extrabold text-slate-900 truncate leading-tight">
                {navItems.find((n) => n.id === activeTab)?.label}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="header" compact />
            <OfflineSyncPanel
              isOnline={offlineSync.isOnline}
              pendingCount={offlineSync.pendingCount}
              recentItems={offlineSync.recentItems}
              syncing={offlineSync.syncing}
              lastSyncedAt={offlineSync.lastSyncedAt}
              lastSavedAt={offlineSync.lastSavedAt}
              storageEngine={offlineSync.storageEngine}
              isPersistent={offlineSync.isPersistent}
              onSyncNow={() => void offlineSync.syncNow(false)}
            />
            <motion.button
              type="button"
              whileHover={{ scale: 1.03, y: -1 }}
              whileTap={{ scale: 0.96 }}
              transition={MOTION_SPRING}
              onClick={() => setNewTicketOpen(true)}
              className="btn-primary-elevated inline-flex items-center gap-1.5 rounded-xl px-3 sm:px-4 py-2 min-h-[38px] text-xs font-bold text-white whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Ticket rapide</span>
              <span className="sm:hidden">Ticket</span>
            </motion.button>
          </div>
        </header>

        {/* Compact offline station warning bar */}
        {!offlineSync.isOnline && (
          <div className="flex items-center justify-center gap-2 bg-amber-500 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm no-print">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>Hors ligne — vos données sont enregistrées localement dans IndexedDB.</span>
          </div>
        )}

        {/* Live 5-day trial countdown bar */}
        {currentUser.plan === 'free_trial' && (
          <TrialCountdownBar
            trialEndsAt={currentUser.trialEndsAt}
            nowMs={nowMs}
            onUpgrade={() => setActiveTab('subscription')}
          />
        )}

        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 pb-28 lg:pb-8 max-w-7xl w-full mx-auto">
          <AnimatePresence mode="wait">
            <PageStage stageKey={`${activeTab}-${stationId}`}>
          {activeTab === 'dashboard' && activeStation && (
            <DashboardView
              station={activeStation}
              bays={stationBays}
              tickets={stationTickets}
              washers={stationWashers}
              tasks={stationTasks}
              nowMs={nowMs}
              onToggleTask={(taskId) => {
                const task = db.tasks.find((t) => t.id === taskId);
                setDb((prev) => ({
                  ...prev,
                  tasks: prev.tasks.map((t) =>
                    t.id === taskId
                      ? {
                          ...t,
                          completed: !t.completed,
                          completedAt: !t.completed ? new Date().toISOString() : undefined,
                        }
                      : t
                  ),
                }));
                if (task && !task.completed) {
                  fireToast('Tâche accomplie !', task.title, 'success');
                }
              }}
              onAddTask={(title, kind) => {
                if (!activeStation) return;
                setDb((prev) => ({
                  ...prev,
                  tasks: [
                    {
                      id: generateId('tsk'),
                      stationId: activeStation.id,
                      title: sanitizeText(title, 120),
                      description:
                        kind === 'urgent'
                          ? 'Tâche prioritaire ajoutée pour suivi immédiat.'
                          : 'Routine quotidienne ajoutée par la direction.',
                      kind,
                      completed: false,
                      icon: kind === 'urgent' ? 'clock' : 'sparkles',
                    },
                    ...prev.tasks,
                  ],
                }));
                fireToast('Nouvelle tâche ajoutée', kind === 'urgent' ? 'Classée en urgente.' : 'Classée en habituelle.', 'info');
              }}
              onOpenNewTicket={() => setNewTicketOpen(true)}
              onGoToBays={() => setActiveTab('bays')}
              onGoToTickets={() => setActiveTab('tickets')}
            />
          )}

          {activeTab === 'bays' && activeStation && (
            <BaysView
              bays={stationBays}
              tickets={stationTickets}
              washers={stationWashers}
              plan={plan}
              nowMs={nowMs}
              onAddBay={(name, type) => {
                setDb((prev) => ({
                  ...prev,
                  bays: [
                    ...prev.bays,
                    {
                      id: generateId('bay'),
                      stationId: activeStation.id,
                      number: stationBays.length + 1,
                      name: sanitizeText(name, 80),
                      type,
                      status: 'available',
                      assignedWasherIds: [],
                      estimatedMinutes: 30,
                    },
                  ],
                }));
                fireToast('Nouvelle baie ajoutée', `${name} est prête à recevoir des véhicules.`, 'success');
              }}
              onAssignTicketToBay={handleAssignTicketToBay}
              onAdvanceBayStatus={handleAdvanceBayStatus}
              onToggleMaintenance={(bayId) => {
                setDb((prev) => ({
                  ...prev,
                  bays: prev.bays.map((b) =>
                    b.id === bayId
                      ? { ...b, status: b.status === 'maintenance' ? 'available' : 'maintenance' }
                      : b
                  ),
                }));
                fireToast('État baie mis à jour', 'Modification enregistrée.', 'info');
              }}
              onOpenNewTicket={() => setNewTicketOpen(true)}
            />
          )}

          {activeTab === 'tickets' && activeStation && (
            <TicketsView
              station={activeStation}
              tickets={stationTickets}
              bays={stationBays}
              washers={stationWashers}
              onOpenNewTicket={() => setNewTicketOpen(true)}
              onMarkPaid={(ticketId) => {
                const existing = db.tickets.find((t) => t.id === ticketId);
                setDb((prev) => ({
                  ...prev,
                  tickets: prev.tickets.map((t) => (t.id === ticketId ? { ...t, paid: true } : t)),
                }));
                if (existing) {
                  void offlineSync.enqueueChange(
                    'ticket',
                    'update',
                    `Paiement ${existing.ticketNumber} · ${existing.plateNumber}`,
                    { id: ticketId, paid: true }
                  );
                }
                fireToast('Paiement encaissé !', 'Le ticket est comptabilisé en caisse.', 'success');
              }}
              onUpdateStatus={(ticketId, status: TicketStatus) => {
                const nowIso = new Date().toISOString();
                const existing = db.tickets.find((t) => t.id === ticketId);
                const isNewlyCompleted = Boolean(existing && existing.status !== 'completed' && status === 'completed');
                const matchedClient =
                  isNewlyCompleted && existing
                    ? db.clients.find(
                        (c) =>
                          c.stationId === existing.stationId &&
                          normalizePlateKey(c.plateNumber) === normalizePlateKey(existing.plateNumber)
                      )
                    : undefined;

                setDb((prev) => ({
                  ...prev,
                  tickets: prev.tickets.map((t) =>
                    t.id === ticketId
                      ? {
                          ...t,
                          status,
                          paid: status === 'completed' ? true : t.paid,
                          completedAt: status === 'completed' ? nowIso : t.completedAt,
                        }
                      : t
                  ),
                  clients:
                    matchedClient && existing
                      ? prev.clients.map((c) =>
                          c.id === matchedClient.id
                            ? {
                                ...c,
                                washesCount: c.washesCount + 1,
                                totalSpent: c.totalSpent + existing.price,
                                lastVisit: nowIso,
                              }
                            : c
                        )
                      : prev.clients,
                }));

                if (matchedClient && matchedClient.washesCount + 1 >= matchedClient.freeWashThreshold) {
                  fireToast(
                    'Lavage gratuit débloqué !',
                    `${matchedClient.plateNumber} a atteint ${matchedClient.washesCount + 1} visites.`,
                    'upgrade'
                  );
                } else {
                  fireToast(
                    'Ticket livré',
                    matchedClient
                      ? `${matchedClient.plateNumber} · +1 lavage ajouté à la carte fidélité.`
                      : 'Le véhicule a été remis au client.',
                    'success'
                  );
                }
              }}
            />
          )}

          {activeTab === 'loyalty' && activeStation && (
            <LoyaltyView
              clients={stationClients}
              onAddClient={(data) => {
                const cleanPlate = formatCleanPlate(data.plateNumber);
                const plateKey = normalizePlateKey(cleanPlate);
                if (!plateKey) {
                  return { ok: false, error: 'Veuillez saisir une plaque d’immatriculation valide.' };
                }
                const duplicate = db.clients.some(
                  (c) => c.stationId === activeStation.id && normalizePlateKey(c.plateNumber) === plateKey
                );
                if (duplicate) {
                  return { ok: false, error: 'Cette plaque est déjà enregistrée sur cette station.' };
                }
                const nowIso = new Date().toISOString();
                setDb((prev) => ({
                  ...prev,
                  clients: [
                    {
                      id: generateId('cli'),
                      stationId: activeStation.id,
                      plateNumber: cleanPlate,
                      name: sanitizeText(data.name, 80),
                      phone: sanitizeText(data.phone, 30),
                      company: data.company ? sanitizeText(data.company, 80) : undefined,
                      washesCount: Math.max(0, Math.min(20, data.initialWashes)),
                      freeWashThreshold: 10,
                      freeWashesRedeemed: 0,
                      totalSpent: 0,
                      lastVisit: nowIso,
                    },
                    ...prev.clients,
                  ],
                }));
                fireToast('Plaque enregistrée !', `${cleanPlate} ajoutée à l’espace fidélité.`, 'success');
                return { ok: true };
              }}
              onRecordWash={(clientId) => {
                const target = db.clients.find((c) => c.id === clientId);
                if (!target) return;
                const nextCount = target.washesCount + 1;
                const nowIso = new Date().toISOString();
                setDb((prev) => ({
                  ...prev,
                  clients: prev.clients.map((c) =>
                    c.id === clientId
                      ? { ...c, washesCount: nextCount, lastVisit: nowIso }
                      : c
                  ),
                }));
                void offlineSync.enqueueChange(
                  'loyalty',
                  'update',
                  `+1 lavage · ${target.plateNumber}`,
                  { id: clientId, washesCount: nextCount, lastVisit: nowIso }
                );
                if (nextCount >= target.freeWashThreshold) {
                  fireToast(
                    '10e lavage atteint !',
                    `${target.plateNumber} peut bénéficier d’un lavage gratuit.`,
                    'upgrade'
                  );
                } else {
                  fireToast(
                    `+1 lavage · ${target.plateNumber}`,
                    `Progression : ${nextCount}/${target.freeWashThreshold} visites.`,
                    'success'
                  );
                }
              }}
              onRedeemFreeWash={(clientId) => {
                const target = db.clients.find((c) => c.id === clientId);
                if (!target || target.washesCount < target.freeWashThreshold) return;
                const nowIso = new Date().toISOString();
                const nextCount = Math.max(0, target.washesCount - target.freeWashThreshold);
                const nextRedeemed = (target.freeWashesRedeemed ?? 0) + 1;
                setDb((prev) => ({
                  ...prev,
                  clients: prev.clients.map((c) =>
                    c.id === clientId
                      ? {
                          ...c,
                          washesCount: nextCount,
                          freeWashesRedeemed: nextRedeemed,
                          lastVisit: nowIso,
                        }
                      : c
                  ),
                }));
                void offlineSync.enqueueChange(
                  'loyalty',
                  'update',
                  `Lavage gratuit · ${target.plateNumber}`,
                  { id: clientId, washesCount: nextCount, freeWashesRedeemed: nextRedeemed, lastVisit: nowIso }
                );
                fireToast(
                  'Lavage gratuit offert !',
                  `Carte de ${target.plateNumber} remise à zéro pour un nouveau cycle.`,
                  'upgrade'
                );
              }}
              onRemoveClient={(clientId) => {
                const target = db.clients.find((c) => c.id === clientId);
                setDb((prev) => ({
                  ...prev,
                  clients: prev.clients.filter((c) => c.id !== clientId),
                }));
                fireToast('Plaque retirée', target ? `${target.plateNumber} supprimée.` : 'Fiche supprimée.', 'info');
              }}
            />
          )}

          {activeTab === 'team' && activeStation && (
            <TeamView
              station={activeStation}
              washers={stationWashers}
              plan={plan}
              onAddWasher={(data) => {
                setDb((prev) => ({
                  ...prev,
                  washers: [
                    ...prev.washers,
                    {
                      id: generateId('wsh'),
                      stationId: activeStation.id,
                      fullName: sanitizeText(data.fullName, 100),
                      phone: sanitizeText(data.phone, 30),
                      specialty: data.specialty,
                      status: 'disponible',
                      commissionPercent: data.commissionPercent,
                      washesToday: 0,
                      earnedToday: 0,
                      hiredAt: new Date().toISOString(),
                    },
                  ],
                }));
                fireToast('Laveur ajouté', `${data.fullName} est prêt à être assigné aux baies.`, 'success');
              }}
              onRemoveWasher={(washerId) => {
                setDb((prev) => ({
                  ...prev,
                  washers: prev.washers.filter((w) => w.id !== washerId),
                }));
                fireToast('Laveur retiré', 'Votre équipe a été mise à jour.', 'info');
              }}
              onToggleWasherStatus={(washerId) => {
                setDb((prev) => ({
                  ...prev,
                  washers: prev.washers.map((w) =>
                    w.id === washerId
                      ? {
                          ...w,
                          status:
                            w.status === 'disponible'
                              ? 'repos'
                              : w.status === 'repos'
                                ? 'disponible'
                                : 'disponible',
                        }
                      : w
                  ),
                }));
              }}
              onUpdateManager={(managerName, managerPhone) => {
                setDb((prev) => ({
                  ...prev,
                  stations: prev.stations.map((s) =>
                    s.id === activeStation.id
                      ? {
                          ...s,
                          managerName: sanitizeText(managerName, 100),
                          managerPhone: sanitizeText(managerPhone, 30),
                        }
                      : s
                  ),
                }));
                fireToast('Gérant mis à jour', managerName, 'success');
              }}
              onUpgradeClick={() => setActiveTab('subscription')}
            />
          )}

          {activeTab === 'finance' && activeStation && (
            <FinanceStockView
              station={activeStation}
              tickets={stationTickets}
              inventory={stationInventory}
              clients={stationClients}
              plan={plan}
              onUpdateStock={(itemId, delta) => {
                setDb((prev) => ({
                  ...prev,
                  inventory: prev.inventory.map((i) =>
                    i.id === itemId
                      ? { ...i, quantity: Math.max(0, i.quantity + delta), updatedAt: new Date().toISOString() }
                      : i
                  ),
                }));
              }}
              onAddStockItem={(name, category: InventoryItem['category'], qty, unit) => {
                setDb((prev) => ({
                  ...prev,
                  inventory: [
                    ...prev.inventory,
                    {
                      id: generateId('inv'),
                      stationId: activeStation.id,
                      name: sanitizeText(name, 100),
                      category,
                      quantity: qty,
                      unit,
                      minThreshold: 3,
                      unitCost: 0,
                      updatedAt: new Date().toISOString(),
                    },
                  ],
                }));
                fireToast('Produit ajouté au stock', name, 'success');
              }}
              onUpgradeClick={() => setActiveTab('subscription')}
            />
          )}

          {activeTab === 'subscription' && (
            <SubscriptionView
              user={currentUser}
              stations={userStations}
              requests={userRequests}
              nowMs={nowMs}
              onSubmitRequest={(requestedPlan, paymentMethod, paymentReference) => {
                setDb((prev) => ({
                  ...prev,
                  subscriptionRequests: [
                    {
                      id: generateId('req'),
                      userId: currentUser.id,
                      ownerName: currentUser.fullName,
                      stationName: activeStation?.name ?? 'Station',
                      city: `${currentUser.city}`,
                      phone: currentUser.phone,
                      currentPlan: currentUser.plan,
                      requestedPlan,
                      amount: PLANS[requestedPlan].priceMonthly,
                      paymentMethod,
                      paymentReference,
                      status: 'pending',
                      createdAt: new Date().toISOString(),
                    },
                    ...prev.subscriptionRequests,
                  ],
                }));
                fireToast(
                  'Demande envoyée',
                  `Votre demande pour le plan ${PLANS[requestedPlan].name} est en cours de vérification.`,
                  'upgrade'
                );
              }}
              onAddStation={(data) => {
                const newStationId = generateId('st');
                setDb((prev) => ({
                  ...prev,
                  stations: [
                    ...prev.stations,
                    {
                      id: newStationId,
                      ownerId: currentUser.id,
                      name: sanitizeText(data.name, 100),
                      city: data.city,
                      commune: data.commune,
                      phone: sanitizeText(data.phone, 30),
                      openingHours: '07:00 - 20:00',
                      managerName: currentUser.fullName,
                      managerPhone: currentUser.phone,
                      commissionRate: 20,
                      createdAt: new Date().toISOString(),
                    },
                  ],
                  bays: [
                    ...prev.bays,
                    {
                      id: generateId('bay'),
                      stationId: newStationId,
                      number: 1,
                      name: 'Baie 1 · Principale',
                      type: 'haute_pression',
                      status: 'available',
                      assignedWasherIds: [],
                      estimatedMinutes: 30,
                    },
                  ],
                }));
                setSelectedStationId(newStationId);
                fireToast('Nouvelle station créée !', `${data.name} (${data.commune})`, 'upgrade');
              }}
            />
          )}

          {activeTab === 'support' && (
            <SupportView
              tickets={userSupport}
              onCreateTicket={(subject, priority: SupportPriority, body) => {
                const nowIso = new Date().toISOString();
                setDb((prev) => ({
                  ...prev,
                  supportTickets: [
                    {
                      id: generateId('sup'),
                      userId: currentUser.id,
                      ownerName: currentUser.fullName,
                      stationName: activeStation?.name ?? 'Station',
                      subject: sanitizeText(subject, 120),
                      priority,
                      status: 'open',
                      createdAt: nowIso,
                      updatedAt: nowIso,
                      messages: [
                        {
                          id: generateId('msg'),
                          senderRole: 'owner',
                          senderName: currentUser.fullName,
                          body: sanitizeText(body, 1000),
                          createdAt: nowIso,
                        },
                      ],
                    },
                    ...prev.supportTickets,
                  ],
                }));
                fireToast('Ticket support ouvert', 'Notre équipe a bien reçu votre message.', 'success');
              }}
              onReplyTicket={(ticketId, body) => {
                const nowIso = new Date().toISOString();
                setDb((prev) => ({
                  ...prev,
                  supportTickets: prev.supportTickets.map((t) =>
                    t.id === ticketId
                      ? {
                          ...t,
                          updatedAt: nowIso,
                          messages: [
                            ...t.messages,
                            {
                              id: generateId('msg'),
                              senderRole: 'owner',
                              senderName: currentUser.fullName,
                              body: sanitizeText(body, 1000),
                              createdAt: nowIso,
                            },
                          ],
                        }
                      : t
                  ),
                }));
              }}
            />
          )}
            </PageStage>
          </AnimatePresence>
        </main>
      </div>

      {activeStation && (
        <UrgentTasksStack
          tasks={stationTasks}
          bays={stationBays}
          tickets={stationTickets}
          nowMs={nowMs}
          onCompleteTask={(taskId) => {
            const task = db.tasks.find((t) => t.id === taskId);
            const nowIso = new Date().toISOString();
            setDb((prev) => ({
              ...prev,
              tasks: prev.tasks.map((t) =>
                t.id === taskId
                  ? { ...t, completed: true, completedAt: nowIso }
                  : t
              ),
            }));
            if (task) {
              void offlineSync.enqueueChange(
                'task',
                'update',
                `Tâche validée · ${task.title}`,
                { id: taskId, completed: true, completedAt: nowIso }
              );
              fireToast('Tâche urgente validée !', task.title, 'success');
            }
          }}
          onGoToBays={() => setActiveTab('bays')}
        />
      )}

      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab)}
        onOpenMenu={() => setMobileMenuOpen(true)}
      />

      <NewTicketModal
        open={newTicketOpen}
        bays={stationBays}
        washers={stationWashers}
        onClose={() => setNewTicketOpen(false)}
        onCreate={handleCreateTicket}
      />

      <PowerUpToast event={toast} onDismiss={() => setToast(null)} />
    </div>
    </MotionConfig>
  );
}
