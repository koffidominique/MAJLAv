import {
  fetchSupabaseDatabase,
  requestPasswordResetSupabase,
  resendVerificationSupabase,
  signInWithSupabase,
  signOutFromSupabase,
  signUpWithSupabase,
  updatePasswordSupabase,
} from '../store/supabaseRepository';
import { isSupabaseConfigured } from '../lib/supabase';
import { saveSessionUserId } from '../store/erpStore';
import { saveSessionToIDB } from '../store/offlineDb';
import { sanitizeText } from '../utils/format';
import { PLANS } from '../constants';
import type { ERPDatabase, UserAccount } from '../types';
import type { RegisterPayload } from '../components/AuthScreen';
import type { ActionResult } from '../components/ResetPasswordView';
import type { AppActions, FireToast, NavigateFn } from './appDeps';
import type { MergeRemoteDatabase, ReplaceDatabaseWithoutQueue } from './useDatabaseSyncBridge';
import type { useOfflineSync } from './useOfflineSync';
import type { OwnerTab } from '../router';

/** Authentication flows: login, logout, register, password reset, verification. */
export interface AuthActionsDeps {
  db: ERPDatabase;
  offlineSync: Pick<ReturnType<typeof useOfflineSync>, 'isOnline'>;
  mergeRemoteDatabase: MergeRemoteDatabase;
  replaceDatabaseWithoutQueue: ReplaceDatabaseWithoutQueue;
  setCurrentUserId: AppActions['setCurrentUserId'];
  setSelectedStationId: AppActions['setSelectedStationId'];
  setMobileMenuOpen: AppActions['setMobileMenuOpen'];
  signOut: AppActions['signOut'];
  navigate: NavigateFn;
  setActiveTab: (tab: OwnerTab) => void;
  isWebmasterRoute: boolean;
  fireToast: FireToast;
}

export function useAuthActions(deps: AuthActionsDeps) {
  const {
    db,
    offlineSync,
    mergeRemoteDatabase,
    replaceDatabaseWithoutQueue,
    setCurrentUserId,
    setSelectedStationId,
    setMobileMenuOpen,
    signOut,
    navigate,
    setActiveTab,
    isWebmasterRoute,
    fireToast,
  } = deps;
  // Public client login — Supabase Auth is the only production identity provider.
  const handleLogin = async (email: string, password: string) => {
    if (!isSupabaseConfigured) {
      return { ok: false, error: 'La connexion Supabase Auth n’est pas configurée.' };
    }
    if (!offlineSync.isOnline) {
      return { ok: false, error: 'La connexion nécessite une connexion internet.' };
    }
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
    if (remote) await mergeRemoteDatabase(remote);
    setCurrentUserId(profile.id);
    saveSessionUserId(profile.id);
    void saveSessionToIDB(profile.id);
    setSelectedStationId('');
    navigate('/app/dashboard');
    const needsOnb =
      profile.role === 'owner' &&
      (!profile.onboardingCompleted || !remote?.stations?.some((s) => s.ownerId === profile.id));
    fireToast(
      `Bienvenue, ${profile.fullName}`,
      needsOnb ? 'Terminons la configuration de votre station.' : 'Connecté via Supabase Auth.',
      'info'
    );
    return { ok: true };
  };

  // Restricted Webmaster login (#/webmaster only), always through Supabase Auth.
  const handleWebmasterLogin = async (email: string, password: string) => {
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      return { ok: false, error: 'Supabase Auth et une connexion internet sont requis.' };
    }
    const authRes = await signInWithSupabase(email, password);
    if ('error' in authRes) return { ok: false, error: 'Identifiants webmaster invalides.' };
    const remote = await fetchSupabaseDatabase().catch(() => null);
    const profile = remote?.users?.find((u) => u.id === authRes.userId);
    if (!profile || profile.role !== 'super_admin') {
      await signOutFromSupabase();
      return { ok: false, error: 'Accès réservé exclusivement au webmaster.' };
    }
    if (remote) await mergeRemoteDatabase(remote);
    setCurrentUserId(profile.id);
    saveSessionUserId(profile.id);
    void saveSessionToIDB(profile.id);
    fireToast('Espace Webmaster ouvert', 'Administration sécurisée des comptes clients.', 'upgrade');
    return { ok: true };
  };

  const handleQuickLogin = (userId: string) => {
    if (!import.meta.env.DEV || isSupabaseConfigured) return;
    const found = db.users.find((u) => u.id === userId);
    if (!found || found.role === 'super_admin') return;
    setCurrentUserId(found.id);
    saveSessionUserId(found.id);
    void saveSessionToIDB(found.id);
    setActiveTab('dashboard');
    setSelectedStationId('');
    fireToast(`Connecté : ${found.fullName}`, `Plan ${PLANS[found.plan].name}`, 'upgrade');
  };

  const handleLogout = async () => {
    if (isSupabaseConfigured) {
      await signOutFromSupabase().catch(() => undefined);
    }
    signOut();
    saveSessionUserId(null);
    void saveSessionToIDB(null);
    setMobileMenuOpen(false);
    if (isWebmasterRoute) {
      navigate('/');
    }
  };

  const handleRegister = async (payload: RegisterPayload) => {
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      return { ok: false, error: 'L’inscription nécessite Supabase Auth et une connexion internet.' };
    }
    const cleanEmail = payload.email.trim().toLowerCase();
    const nowIso = new Date().toISOString();
    const trialEnds = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
    const res = await signUpWithSupabase({
      fullName: payload.fullName,
      email: cleanEmail,
      phone: payload.phone,
      password: payload.password,
      city: payload.city,
      requestedPlan: payload.requestedPlan,
    });
    if ('error' in res) return { ok: false, error: res.error };
    if (res.needsEmailConfirmation) return { ok: true, needsEmailConfirmation: true };

    const remote = await fetchSupabaseDatabase().catch(() => null);
    if (remote) await mergeRemoteDatabase(remote);
    const localProfile: UserAccount = {
      id: res.userId,
      fullName: sanitizeText(payload.fullName, 100),
      email: cleanEmail,
      phone: sanitizeText(payload.phone, 30),
      role: 'owner',
      plan: 'free_trial',
      status: 'active',
      trialStartsAt: nowIso,
      trialEndsAt: trialEnds,
      createdAt: nowIso,
      city: payload.city,
      onboardingCompleted: false,
    };
    replaceDatabaseWithoutQueue((previous) => ({
      ...previous,
      users: previous.users.some((user) => user.id === res.userId)
        ? previous.users
        : [...previous.users, localProfile],
    }));
    setCurrentUserId(res.userId);
    saveSessionUserId(res.userId);
    void saveSessionToIDB(res.userId);
    navigate('/');
    fireToast('Compte créé !', 'Configurons votre station en 4 étapes rapides.', 'upgrade');
    return { ok: true };
  };

  const handleForgotPassword = async (email: string) => {
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      return { ok: false, error: 'La réinitialisation nécessite Supabase Auth et internet.' };
    }
    const res = await requestPasswordResetSupabase(email);
    if ('error' in res) return { ok: false, error: res.error };
    return { ok: true };
  };

  const handleResetPassword = async (password: string): Promise<ActionResult> => {
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      return { ok: false, error: 'La réinitialisation nécessite Supabase Auth et internet.' };
    }
    const result = await updatePasswordSupabase(password);
    if ('error' in result) return { ok: false, error: result.error };
    return { ok: true };
  };

  const handleResendVerification = async (email: string): Promise<ActionResult> => {
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      return { ok: false, error: 'Le renvoi nécessite Supabase Auth et internet.' };
    }
    const result = await resendVerificationSupabase(email);
    if ('error' in result) return { ok: false, error: result.error };
    return { ok: true };
  };

  const handleEmailVerified = async (userId: string): Promise<void> => {
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      throw new Error('La vérification du profil nécessite une connexion internet.');
    }
    const remote = await fetchSupabaseDatabase();
    const profile = remote?.users?.find((user) => user.id === userId);
    if (!profile) throw new Error('Le profil associé à ce compte est introuvable.');
    if (remote) await mergeRemoteDatabase(remote);
    setCurrentUserId(profile.id);
    saveSessionUserId(profile.id);
    void saveSessionToIDB(profile.id);
    navigate('/app/dashboard');
    fireToast('E-mail vérifié', `Bienvenue, ${profile.fullName}.`, 'success');
  };

  const handleAuthBack = async (): Promise<void> => {
    await handleLogout();
    navigate('/login');
  };

  return {
    handleLogin,
    handleWebmasterLogin,
    handleQuickLogin,
    handleLogout,
    handleRegister,
    handleForgotPassword,
    handleResetPassword,
    handleResendVerification,
    handleEmailVerified,
    handleAuthBack,
  };
}
