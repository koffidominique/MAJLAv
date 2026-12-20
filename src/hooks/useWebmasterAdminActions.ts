import { updateProfileStatusSupabase } from '../store/supabaseRepository';
import { isSupabaseConfigured } from '../lib/supabase';
import type { AccountStatus } from '../types';
import type { AppActions, FireToast } from './appDeps';

/** Webmaster account administration: status toggle and trial extension. */
export interface WebmasterAdminActionsDeps {
  updateAuth: AppActions['updateAuth'];
  fireToast: FireToast;
}

export function useWebmasterAdminActions(deps: WebmasterAdminActionsDeps) {
  const { updateAuth, fireToast } = deps;
const handleUpdateUserStatus = (userId: string, status: AccountStatus) => {
if (isSupabaseConfigured) {
  void updateProfileStatusSupabase(userId, status);
}
updateAuth((auth) => ({
  ...auth,
  users: auth.users.map((u) => (u.id === userId ? { ...u, status } : u)),
}));
fireToast(
  status === 'active' ? 'Compte client activé' : 'Statut mis à jour',
  status === 'active' ? 'Le propriétaire peut désormais se connecter.' : 'Compte suspendu.',
  status === 'active' ? 'success' : 'warning'
);
};

const handleExtendTrial = (userId: string, days: number) => {
updateAuth((auth) => ({
  ...auth,
  users: auth.users.map((u) => {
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
};

  return {
    handleUpdateUserStatus,
    handleExtendTrial,
  };
}
