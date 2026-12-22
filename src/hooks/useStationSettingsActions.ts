import { isUuid } from '../store/entityMapper';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  updateProfileSupabase,
  updateStationBrandingSupabase,
  updateStationSupabase,
} from '../store/supabaseRepository';
import { createAuditEntry } from '../lib/p2';
import {
  clearStoredBranding,
  isSafeHttpUrl,
  isSafeLogoDataUrl,
  sanitizeBranding,
  saveStoredBranding,
} from '../lib/branding';
import { generateId, sanitizeText } from '../utils/format';
import { PLANS } from '../constants';
import {
  profileSchema,
  stationSchema,
} from '../lib/validation/schemas';
import type {
  ERPDatabase,
  Station,
  StationBranding,
  StationPricing,
  UserAccount,
} from '../types';
import type { AppPermissions } from '../lib/permissions';
import type {
  SettingsResult,
  StationSettingsInput,
} from '../components/AccountSettingsView';
import type { ActionResult } from '../components/ResetPasswordView';
import type { AppActions, FireToast } from './appDeps';
import { useAlertDialog } from '../components/ui/AlertDialogProvider';
import type {
  MergeRemoteDatabase,
  ReplaceDatabaseWithoutQueue,
} from './useDatabaseSyncBridge';
import type { useOfflineSync } from './useOfflineSync';

/** Account/station settings: profile, password, station CRUD, pricing. */
export interface StationSettingsActionsDeps {
  db: ERPDatabase;
  currentUser: UserAccount | null;
  activeStation: Station | null;
  permissions: AppPermissions;
  userStations: Station[];
  selectedStationId: string;
  offlineSync: Pick<ReturnType<typeof useOfflineSync>, 'isOnline'>;
  mergeRemoteDatabase: MergeRemoteDatabase;
  replaceDatabaseWithoutQueue: ReplaceDatabaseWithoutQueue;
  updateAuth: AppActions['updateAuth'];
  updateStation: AppActions['updateStation'];
  setDb: AppActions['setDb'];
  setSelectedStationId: AppActions['setSelectedStationId'];
  handleResetPassword: (password: string) => Promise<ActionResult>;
  fireToast: FireToast;
}

export function useStationSettingsActions(deps: StationSettingsActionsDeps) {
  const { confirm } = useAlertDialog();
  const {
    db,
    currentUser,
    activeStation,
    permissions,
    userStations,
    selectedStationId,
    offlineSync,
    replaceDatabaseWithoutQueue,
    updateAuth,
    updateStation,
    setDb,
    setSelectedStationId,
    handleResetPassword,
    fireToast,
  } = deps;
  const handleUpdateProfileSettings = async (
    input: { fullName: string; phone: string; city: string }
  ): Promise<SettingsResult> => {
    if (!currentUser) return { ok: false, error: 'Session expirée.' };
    const validation = profileSchema.safeParse(input);
    if (!validation.success) {
      return { ok: false, error: validation.error.issues[0]?.message ?? 'Profil invalide.' };
    }
    if (isSupabaseConfigured) {
      if (!offlineSync.isOnline) return { ok: false, error: 'La modification du profil nécessite une connexion internet.' };
      if (!isUuid(currentUser.id)) return { ok: false, error: 'Le profil Supabase est introuvable.' };
      const result = await updateProfileSupabase({ userId: currentUser.id, ...input });
      if ('error' in result) return { ok: false, error: result.error };
    }
    updateAuth((auth) => ({
      ...auth,
      users: auth.users.map((user) => user.id === currentUser.id
        ? {
            ...user,
            fullName: sanitizeText(input.fullName, 100),
            phone: sanitizeText(input.phone, 30),
            city: input.city,
          }
        : user
      ),
    }));
    fireToast('Profil mis à jour', 'Vos informations personnelles sont enregistrées.', 'success', 'settings');
    return { ok: true };
  };

  const handleUpdatePasswordSettings = async (password: string): Promise<SettingsResult> => {
    const result = await handleResetPassword(password);
    if (result.ok) {
      fireToast('Mot de passe mis à jour', 'Votre mot de passe a été modifié.', 'success', 'settings');
    }
    return result;
  };

  const handleWebmasterPasswordChange = async (password: string): Promise<SettingsResult> => {
    if (currentUser?.role !== 'super_admin') {
      return { ok: false, error: 'Accès réservé au webmaster.' };
    }
    return handleUpdatePasswordSettings(password);
  };

  const handleUpdateStationSettings = async (
    stationId: string,
    input: StationSettingsInput
  ): Promise<SettingsResult> => {
    const station = db.stations.find((item) => item.id === stationId);
    if (!station || !currentUser) return { ok: false, error: 'Station introuvable.' };
    const canManage = permissions.canManageStations && (
      currentUser.role === 'super_admin' || station.ownerId === currentUser.id
    );
    if (!canManage) return { ok: false, error: 'Seul le propriétaire peut modifier cette station.' };
    const validation = stationSchema.safeParse(input);
    if (!validation.success) {
      return { ok: false, error: validation.error.issues[0]?.message ?? 'Informations de station invalides.' };
    }
    let remoteUpdated = false;
    if (isSupabaseConfigured && offlineSync.isOnline && isUuid(station.id)) {
      const result = await updateStationSupabase(station.id, input);
      if ('error' in result) return { ok: false, error: result.error };
      remoteUpdated = true;
    }
    const changes = {
      name: sanitizeText(input.name, 100),
      city: input.city,
      commune: input.commune,
      phone: sanitizeText(input.phone, 30),
      openingHours: sanitizeText(input.openingHours, 40),
      managerName: sanitizeText(input.managerName, 100),
      managerPhone: sanitizeText(input.managerPhone, 30),
      commissionRate: Math.round(input.commissionRate),
      updatedAt: new Date().toISOString(),
    };
    const updateStationDatabase = (previous: ERPDatabase): ERPDatabase => ({
      ...previous,
      stations: previous.stations.map((item) => item.id === stationId
        ? { ...item, ...changes }
        : item
      ),
    });
    if (remoteUpdated) {
      replaceDatabaseWithoutQueue(updateStationDatabase);
    } else {
      updateStation((station) => ({
        ...station,
        stations: station.stations.map((item) => item.id === stationId
          ? { ...item, ...changes }
          : item
        ),
      }));
    }
    fireToast('Station mise à jour', changes.name, 'success', 'settings');
    return { ok: true, stationId };
  };

  const handleCreateStation = async (input: StationSettingsInput): Promise<SettingsResult> => {
    if (!currentUser || !permissions.canManageStations) {
      return { ok: false, error: 'Seul le propriétaire peut créer une station.' };
    }
    const planDefinition = PLANS[currentUser.plan];
    if (planDefinition.maxStations !== -1 && userStations.length >= planDefinition.maxStations) {
      return { ok: false, error: `La limite de ${planDefinition.name} est atteinte.` };
    }
    const validation = stationSchema.safeParse(input);
    if (!validation.success) {
      return { ok: false, error: validation.error.issues[0]?.message ?? 'Informations de station invalides.' };
    }
    const now = new Date().toISOString();
    const newStationId = generateId('st');
    updateStation((station) => ({
      ...station,
      stations: [
        ...station.stations,
        {
          id: newStationId,
          ownerId: currentUser.id,
          name: sanitizeText(input.name, 100),
          city: input.city,
          commune: input.commune,
          phone: sanitizeText(input.phone, 30),
          openingHours: sanitizeText(input.openingHours, 40),
          managerName: sanitizeText(input.managerName, 100),
          managerPhone: sanitizeText(input.managerPhone, 30),
          commissionRate: Math.round(input.commissionRate),
          createdAt: now,
        },
      ],
      bays: [
        ...station.bays,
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
    fireToast('Nouvelle station créée !', `${input.name} (${input.commune})`, 'upgrade', 'settings');
    return { ok: true, stationId: newStationId };
  };

  const handleUpdatePricing = (pricing: StationPricing, stationId = activeStation?.id) => {
    if (!stationId || !currentUser || !permissions.canManagePricing || !userStations.some((station) => station.id === stationId)) return;
    const station = db.stations.find((item) => item.id === stationId);
    if (!station) return;
    const entry = createAuditEntry({
      stationId: station.id,
      actorId: currentUser.id,
      actorName: currentUser.fullName,
      action: 'pricing_changed',
      label: `Prestations & tarifs · ${station.name}`,
      oldValue: station.pricing ? JSON.stringify({ categories: station.pricing.categories ?? [], formulas: station.pricing.formulas }) : '',
      newValue: JSON.stringify({ categories: pricing.categories ?? [], formulas: pricing.formulas }),
    });
    setDb((previous) => ({
      ...previous,
      stations: previous.stations.map((item) =>
        item.id === station.id ? { ...item, pricing, updatedAt: new Date().toISOString() } : item
      ),
      auditEntries: [entry, ...previous.auditEntries],
    }));
    fireToast('Prestations et tarifs enregistrés', 'Les nouveaux tickets utiliseront le catalogue de cette station.', 'success', 'settings');
  };

  const handleDeleteStation = async (stationId: string): Promise<SettingsResult> => {
    const station = db.stations.find((item) => item.id === stationId);
    if (!currentUser || !permissions.canManageStations || (station && station.ownerId !== currentUser.id && currentUser.role !== 'super_admin')) {
      fireToast('Action propriétaire requise', 'Un gérant ne peut pas supprimer une station.', 'warning');
      return { ok: false, error: 'Un gérant ne peut pas supprimer une station.' };
    }
    if (!station) return { ok: false, error: 'Station introuvable.' };
    if (!await confirm({
      title: `Supprimer la station « ${station.name} » ?`,
      description: 'Cette opération supprimera la station et ses données associées. Elle ne pourra pas être annulée.',
      confirmLabel: 'Supprimer définitivement',
      variant: 'destructive',
    })) {
      return { ok: true, cancelled: true };
    }
    setDb((previous) => ({
      ...previous,
      stations: previous.stations.filter((item) => item.id !== stationId),
      bays: previous.bays.filter((item) => item.stationId !== stationId),
      washers: previous.washers.filter((item) => item.stationId !== stationId),
      tickets: previous.tickets.filter((item) => item.stationId !== stationId),
      inventory: previous.inventory.filter((item) => item.stationId !== stationId),
      clients: previous.clients.filter((item) => item.stationId !== stationId),
      tasks: previous.tasks.filter((item) => item.stationId !== stationId),
    }));
    if (selectedStationId === stationId) setSelectedStationId('');
    clearStoredBranding(stationId);
    fireToast('Station supprimée', station.name, 'info', 'settings');
    return { ok: true, stationId };
  };

  const handleUpdateBranding = async (
    stationId: string,
    branding: StationBranding
  ): Promise<SettingsResult> => {
    const station = db.stations.find((item) => item.id === stationId);
    if (!station || !currentUser) return { ok: false, error: 'Station introuvable.' };
    const canManage = permissions.canManageStations && (
      currentUser.role === 'super_admin' || station.ownerId === currentUser.id
    );
    if (!canManage) {
      return { ok: false, error: 'Seul le propriétaire peut personnaliser l’application.' };
    }
    // Sanitise avant persistance : couleur, logo (data URL), URLs et longueurs.
    const clean = sanitizeBranding(branding);
    if (!isSafeLogoDataUrl(clean.logoDataUrl)) {
      return { ok: false, error: 'Le logo fourni est invalide ou trop volumineux.' };
    }
    if (!isSafeHttpUrl(clean.googleMapsUrl ?? '')) {
      return { ok: false, error: 'Le lien Google Maps est invalide.' };
    }

    let remoteUpdated = false;
    if (isSupabaseConfigured && offlineSync.isOnline && isUuid(station.id)) {
      const result = await updateStationBrandingSupabase(
        station.id,
        clean as unknown as Record<string, unknown>
      );
      if ('error' in result) return { ok: false, error: result.error };
      remoteUpdated = true;
    }

    const entry = createAuditEntry({
      stationId: station.id,
      actorId: currentUser.id,
      actorName: currentUser.fullName,
      action: 'branding_changed',
      label: `Identité & App · ${station.name}`,
      oldValue: station.branding ? JSON.stringify({ appName: station.branding.appName, accentColor: station.branding.accentColor, logoDataUrl: '' }) : '',
      newValue: JSON.stringify({ appName: clean.appName, accentColor: clean.accentColor, logoDataUrl: '' }),
    });
    const applyBranding = (previous: ERPDatabase): ERPDatabase => ({
      ...previous,
      stations: previous.stations.map((item) => item.id === stationId
        ? { ...item, branding: clean, updatedAt: new Date().toISOString() }
        : item
      ),
      auditEntries: [entry, ...previous.auditEntries],
    });
    if (remoteUpdated) {
      replaceDatabaseWithoutQueue(applyBranding);
    } else {
      // updateStation porte sur la tranche stations ; on n'y injecte que les
      // stations et les entrées d'audit (auditEntries vit dans ERPDatabase).
      updateStation((state) => ({
        ...state,
        stations: applyBranding({ ...db, ...state }).stations,
      }));
      setDb((previous) => ({
        ...previous,
        auditEntries: [entry, ...previous.auditEntries],
      }));
    }
    // Le cache local reflète exactement l'état persisté (évite les divergences
    // entre le brouillon d'édition, localStorage et l'état du store).
    saveStoredBranding(stationId, clean);
    fireToast(
      'Personnalisation enregistrée',
      clean.appName ? `${clean.appName} est prêt.` : 'Vos réglages sont actifs.',
      'success',
      'settings'
    );
    return { ok: true, stationId };
  };

  return {
    handleUpdateProfileSettings,
    handleUpdatePasswordSettings,
    handleWebmasterPasswordChange,
    handleUpdateStationSettings,
    handleUpdateBranding,
    handleCreateStation,
    handleUpdatePricing,
    handleDeleteStation,
  };
}
