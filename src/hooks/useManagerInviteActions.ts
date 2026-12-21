import {
  acceptManagerInvite,
  requestManagerMagicLink,
  sendManagerInviteEmail,
} from '../lib/wave';
import {
  fetchSupabaseDatabase,
  getSupabaseAuthUser,
  getSupabaseSessionUserId,
  updatePasswordSupabase,
} from '../store/supabaseRepository';
import {
  discardSyncMutation,
  getPendingSyncMutations,
  saveSessionToIDB,
} from '../store/offlineDb';
import { saveSessionUserId } from '../store/erpStore';
import { isManagerInviteExpired, managerInviteLink } from '../utils/p1';
import {
  managerInviteSchema,
  passwordSchema,
} from '../lib/validation/schemas';
import { isSupabaseConfigured } from '../lib/supabase';
import { generateId } from '../utils/format';
import type {
  ERPDatabase,
  ManagerInvite,
  ManagerPermissions,
  Station,
  UserAccount,
} from '../types';
import type { AppPermissions } from '../lib/permissions';
import type { AppActions, FireToast, NavigateFn } from './appDeps';
import type {
  MergeRemoteDatabase,
  ReplaceDatabaseWithoutQueue,
} from './useDatabaseSyncBridge';
import type { useOfflineSync } from './useOfflineSync';

/** Manager invitations: creation, revocation, magic link and acceptance flows. */
export interface ManagerInviteActionsDeps {
  inviteToken: string | null;
  db: ERPDatabase;
  currentUser: UserAccount | null;
  activeStation: Station | null;
  permissions: AppPermissions;
  offlineSync: Pick<ReturnType<typeof useOfflineSync>, 'refreshQueue'>;
  mergeRemoteDatabase: MergeRemoteDatabase;
  replaceDatabaseWithoutQueue: ReplaceDatabaseWithoutQueue;
  updateStation: AppActions['updateStation'];
  setDb: AppActions['setDb'];
  setCurrentUserId: AppActions['setCurrentUserId'];
  navigate: NavigateFn;
  fireToast: FireToast;
}

export function useManagerInviteActions(deps: ManagerInviteActionsDeps) {
  const {
    inviteToken,
    db,
    currentUser,
    activeStation,
    permissions,
    offlineSync,
    mergeRemoteDatabase,
    replaceDatabaseWithoutQueue,
    updateStation,
    setDb,
    setCurrentUserId,
    navigate,
    fireToast,
  } = deps;
  const handleInvite = async (input: {
    email: string;
    role: 'manager' | 'cashier';
    permissions: ManagerPermissions;
  }): Promise<string> => {
    if (!activeStation || !currentUser || !permissions.canManageTeam) {
      throw new Error('Vous ne pouvez pas inviter de membre sur cette station.');
    }
    const validation = managerInviteSchema.safeParse(input);
    if (!validation.success) {
      throw new Error(validation.error.issues[0]?.message ?? 'Invitation invalide.');
    }
    const now = new Date().toISOString();
    const inviteToken = generateId('invite');
    const invite: ManagerInvite = {
      id: generateId('inv'),
      stationId: activeStation.id,
      ownerId: activeStation.ownerId,
      email: validation.data.email,
      role: validation.data.role,
      permissions: validation.data.permissions,
      status: 'pending',
      inviteToken,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      createdAt: now,
    };
    updateStation((station) => ({ ...station, managerInvites: [invite, ...station.managerInvites] }));
    let link = managerInviteLink(inviteToken);
    if (isSupabaseConfigured) {
      try {
        const result = await sendManagerInviteEmail({
          email: invite.email,
          stationId: activeStation.id,
          inviteToken,
          localId: invite.id,
          role: invite.role,
          permissions: invite.permissions,
        });
        if (result.inviteLink) link = result.inviteLink;
        // The function has upserted the same local_id. Reconcile its UUID and
        // remove only the already-persisted create from the offline journal.
        const remote = await fetchSupabaseDatabase().catch(() => null);
        if (remote) {
          await mergeRemoteDatabase(remote);
          const saved = remote.managerInvites?.some((item) =>
            item.inviteToken === inviteToken || item.localId === invite.id
          );
          if (saved) {
            const pending = await getPendingSyncMutations();
            await Promise.all(
              pending
                .filter((item) =>
                  item.entity === 'managerInvite' &&
                  (item.entityId === invite.id || item.payload.id === invite.id ||
                    item.payload.localId === invite.id || item.payload.inviteToken === inviteToken)
                )
                .map((item) => discardSyncMutation(item.id))
            );
            await offlineSync.refreshQueue();
          }
        }
        fireToast('Invitation envoyée', `Magic link envoyé à ${invite.email}.`, 'success');
      } catch (error) {
        fireToast(
          'Invitation locale créée',
          error instanceof Error ? `${error.message} Le lien reste disponible.` : 'Le lien reste disponible.',
          'warning'
        );
      }
    } else {
      fireToast('Invitation locale créée', 'Copiez le lien ou ouvrez le mailto pour la partager.', 'info');
    }
    return link;
  };

  const handleRevokeInvite = (inviteId: string) => {
    if (!permissions.canManageTeam || !activeStation) return;
    const invite = db.managerInvites.find((item) => item.id === inviteId);
    if (!invite || invite.stationId !== activeStation.id) return;
    updateStation((station) => ({
      ...station,
      managerInvites: station.managerInvites.map((invite) =>
        invite.id === inviteId ? { ...invite, status: 'revoked', updatedAt: new Date().toISOString() } : invite
      ),
    }));
    fireToast('Invitation révoquée', 'Le lien ne pourra plus activer ce rôle.', 'info');
  };

  const handleRequestInviteMagicLink = async (email: string) => {
    if (!inviteToken) return;
    await requestManagerMagicLink(email, inviteToken);
  };

  const handleAcceptRemoteInvite = async (password: string) => {
    if (!inviteToken) throw new Error('Jeton d’invitation introuvable.');
    const passwordValidation = passwordSchema.safeParse(password);
    if (!passwordValidation.success) throw new Error(passwordValidation.error.issues[0]?.message ?? 'Mot de passe invalide.');
    const authUser = await getSupabaseAuthUser();
    if (!authUser?.email) throw new Error('La session Supabase ou son adresse email est introuvable.');
    const remoteBeforeAccept = await fetchSupabaseDatabase().catch(() => null);
    const invitation = remoteBeforeAccept?.managerInvites?.find((item) => item.inviteToken === inviteToken)
      ?? db.managerInvites.find((item) => item.inviteToken === inviteToken);
    if (!invitation) throw new Error('Invitation introuvable. Actualisez les données puis réessayez.');
    if (invitation.status !== 'pending') throw new Error('Cette invitation est déjà acceptée ou révoquée.');
    if (isManagerInviteExpired(invitation)) {
      throw new Error('Cette invitation a expiré. Demandez une nouvelle invitation.');
    }
    const invitedEmail = invitation.email;
    const profileEmail = remoteBeforeAccept?.users?.find((user) => user.id === authUser.id)?.email
      ?? authUser.email;
    if (profileEmail.toLowerCase() !== invitedEmail.toLowerCase()) {
      throw new Error('Cette invitation est réservée à une autre adresse email.');
    }
    if (remoteBeforeAccept) await mergeRemoteDatabase(remoteBeforeAccept);
    const passwordResult = await updatePasswordSupabase(password);
    if ('error' in passwordResult) throw new Error(passwordResult.error);
    await acceptManagerInvite(inviteToken);
    const remote = await fetchSupabaseDatabase().catch(() => null);
    const userId = (await getSupabaseSessionUserId()) ?? authUser.id;
    const remoteUser = remote?.users?.find((user) => user.id === userId);
    if (remote) await mergeRemoteDatabase(remote);
    if (!remoteUser) {
      // The RPC has already committed the invitation. If the follow-up read
      // failed, keep an offline-consistent profile without queueing a second
      // remote mutation; the next Supabase refresh remains authoritative.
      replaceDatabaseWithoutQueue((previous) => {
        const existing = previous.users.find((user) =>
          user.id === userId || user.email.toLowerCase() === invitation.email.toLowerCase()
        );
        const owner = previous.users.find((user) => user.id === invitation.ownerId);
        const emailName = invitation.email.split('@')[0] || 'Invité';
        const fullName = existing?.fullName || (emailName.length >= 2 ? emailName : 'Invité');
        const manager: UserAccount = {
          ...(existing ?? {}),
          id: userId,
          fullName,
          email: invitation.email,
          phone: existing?.phone ?? '',
          role: invitation.role,
          ownerId: invitation.ownerId,
          permissions: invitation.permissions,
          plan: owner?.plan ?? existing?.plan ?? 'free_trial',
          status: 'active',
          createdAt: existing?.createdAt ?? new Date().toISOString(),
          city: existing?.city ?? owner?.city ?? 'Abidjan',
          onboardingCompleted: true,
        };
        return {
          ...previous,
          users: [
            manager,
            ...previous.users.filter((user) =>
              user.id !== userId && user.email.toLowerCase() !== invitation.email.toLowerCase()
            ),
          ],
          managerInvites: previous.managerInvites.map((item) =>
            item.inviteToken === inviteToken
              ? { ...item, status: 'accepted', updatedAt: new Date().toISOString() }
              : item
          ),
        };
      });
    }
    setCurrentUserId(userId);
    saveSessionUserId(userId);
    void saveSessionToIDB(userId);
    navigate('/app/dashboard');
    fireToast('Invitation acceptée', 'Votre rôle et vos permissions ont été mis à jour.', 'success');
  };

  const handleAcceptLocalInvite = (invite: ManagerInvite) => {
    if (invite.status !== 'pending') return;
    if (isManagerInviteExpired(invite)) {
      fireToast('Invitation expirée', 'Demandez une nouvelle invitation à la station.', 'warning');
      return;
    }
    const owner = db.users.find((user) => user.id === invite.ownerId);
    const existing = db.users.find((user) => user.email.toLowerCase() === invite.email.toLowerCase());
    const manager: UserAccount = existing
      ? {
          ...existing,
          role: invite.role,
          ownerId: invite.ownerId,
          permissions: invite.permissions,
          plan: owner?.plan ?? existing.plan,
          status: 'active',
        }
      : {
          id: generateId('mgr'),
          fullName: invite.email.split('@')[0]!,
          email: invite.email,
          phone: '',
          role: invite.role,
          ownerId: invite.ownerId,
          permissions: invite.permissions,
          plan: owner?.plan ?? 'free_trial',
          status: 'active',
          createdAt: new Date().toISOString(),
          city: owner?.city ?? 'Abidjan',
          onboardingCompleted: true,
        };
    setDb((previous) => ({
      ...previous,
      users: existing
        ? previous.users.map((user) => (user.id === existing.id ? manager : user))
        : [manager, ...previous.users],
      managerInvites: previous.managerInvites.map((item) =>
        item.id === invite.id ? { ...item, status: 'accepted', updatedAt: new Date().toISOString() } : item
      ),
    }));
    setCurrentUserId(manager.id);
    saveSessionUserId(manager.id);
    void saveSessionToIDB(manager.id);
    navigate('/app/dashboard');
    fireToast('Invitation acceptée en local', 'Vos permissions sont actives sur cet appareil.', 'success');
  };

  return {
    handleInvite,
    handleRevokeInvite,
    handleRequestInviteMagicLink,
    handleAcceptRemoteInvite,
    handleAcceptLocalInvite,
  };
}
