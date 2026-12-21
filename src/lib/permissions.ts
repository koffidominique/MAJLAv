import { PLANS } from '../constants';
import type { OwnerTab } from '../router/types';
import type { ManagerPermissions, PlanDefinition, PlanId, UserAccount } from '../types';

export interface AppPermissions extends ManagerPermissions {
  canAccessCash: boolean;
  canApplyDiscounts: boolean;
  canManageTickets: boolean;
  canCollectPayment: boolean;
  canManageStations: boolean;
  canManageBays: boolean;
  canManageInventory: boolean;
  canManageFleet: boolean;
  canExportReports: boolean;
  canUseCommissions: boolean;
  canViewAudit: boolean;
  canAccessWebmaster: boolean;
  canAccessTab: (tab: OwnerTab) => boolean;
}

export type PermissionGroup = 'cash' | 'pricing' | 'team';

export interface PermissionDescriptor {
  key: keyof ManagerPermissions;
  label: string;
  description: string;
  group: PermissionGroup;
}

export const PERMISSION_GROUP_LABELS: Record<PermissionGroup, string> = {
  cash: 'Caisse & Encaissement',
  pricing: 'Prix & Tickets',
  team: 'Équipe & Finances',
};

export const GRANULAR_PERMISSION_DESCRIPTORS: PermissionDescriptor[] = [
  {
    key: 'canAccessCash',
    label: 'Accès à la caisse',
    description: 'Ouvrir une session de caisse, consulter le solde et saisir des dépenses.',
    group: 'cash',
  },
  {
    key: 'canCollectPayments',
    label: 'Encaisser les tickets',
    description: 'Marquer les tickets comme payés (espèces / Mobile Money).',
    group: 'cash',
  },
  {
    key: 'canCloseCash',
    label: 'Valider la clôture Z',
    description: 'Saisir les montants réels comptés et clôturer la caisse journalière.',
    group: 'cash',
  },
  {
    key: 'canManagePricing',
    label: 'Modifier les prix & tarifs',
    description: 'Éditer le catalogue des formules et modifier le prix des tickets ouverts.',
    group: 'pricing',
  },
  {
    key: 'canApplyDiscounts',
    label: 'Appliquer des remises',
    description: 'Accorder une remise motivée sur un ticket avant encaissement.',
    group: 'pricing',
  },
  {
    key: 'canDeleteTickets',
    label: 'Supprimer / annuler des tickets',
    description: 'Annuler ou supprimer un ticket ouvert avec motif tracé dans l’audit.',
    group: 'pricing',
  },
  {
    key: 'canViewProfit',
    label: 'Voir les bénéfices',
    description: 'Consulter les marges, totaux des dépenses, rapports et bénéfice net.',
    group: 'team',
  },
  {
    key: 'canManageTeam',
    label: 'Gérer l’équipe & la paie',
    description: 'Ajouter des laveurs, inviter des membres et préparer les versements.',
    group: 'team',
  },
];

export const PERMISSION_PRESETS: Array<{
  id: 'cashier' | 'manager_ops' | 'manager_full' | 'readonly';
  label: string;
  role: 'manager' | 'cashier';
  description: string;
  permissions: Required<ManagerPermissions>;
}> = [
  {
    id: 'cashier',
    label: 'Caissier standard',
    role: 'cashier',
    description: 'Encaisse les tickets et accède à la caisse sans modifier les prix ni voir les marges.',
    permissions: {
      canAccessCash: true,
      canCollectPayments: true,
      canCloseCash: false,
      canManagePricing: false,
      canApplyDiscounts: false,
      canDeleteTickets: false,
      canViewProfit: false,
      canManageTeam: false,
    },
  },
  {
    id: 'manager_ops',
    label: 'Gérant opérations',
    role: 'manager',
    description: 'Gère la caisse, l’équipe et les remises, mais les tarifs et suppressions restent verrouillés.',
    permissions: {
      canAccessCash: true,
      canCollectPayments: true,
      canCloseCash: true,
      canManagePricing: false,
      canApplyDiscounts: true,
      canDeleteTickets: false,
      canViewProfit: false,
      canManageTeam: true,
    },
  },
  {
    id: 'manager_full',
    label: 'Gérant complet',
    role: 'manager',
    description: 'Accès opérationnel et financier complet sur la station (hors suppression de station).',
    permissions: {
      canAccessCash: true,
      canCollectPayments: true,
      canCloseCash: true,
      canManagePricing: true,
      canApplyDiscounts: true,
      canDeleteTickets: true,
      canViewProfit: true,
      canManageTeam: true,
    },
  },
  {
    id: 'readonly',
    label: 'Accès restreint',
    role: 'cashier',
    description: 'Aucune action sur la caisse, les encaissements ou les prix.',
    permissions: {
      canAccessCash: false,
      canCollectPayments: false,
      canCloseCash: false,
      canManagePricing: false,
      canApplyDiscounts: false,
      canDeleteTickets: false,
      canViewProfit: false,
      canManageTeam: false,
    },
  },
];

const OPERATIONAL_DEFAULTS: ManagerPermissions = {
  canDeleteTickets: false,
  canViewProfit: false,
  canManagePricing: false,
  canCloseCash: false,
  canManageTeam: false,
};

const OWNER_PERMISSIONS: Required<ManagerPermissions> = {
  canDeleteTickets: true,
  canViewProfit: true,
  canManagePricing: true,
  canCloseCash: true,
  canManageTeam: true,
  canAccessCash: true,
  canCollectPayments: true,
  canApplyDiscounts: true,
};

/** Normalize a partial/legacy ManagerPermissions object into explicit booleans for UI editing. */
export function normalizePermissions(
  permissions?: Partial<ManagerPermissions> | null,
  role?: UserAccount['role']
): Required<ManagerPermissions> {
  const isPrivileged = role === 'owner' || role === 'super_admin';
  if (isPrivileged) return { ...OWNER_PERMISSIONS };
  const base = { ...OPERATIONAL_DEFAULTS, ...(permissions ?? {}) };
  const canViewProfit = Boolean(base.canViewProfit);
  const canCloseCash = Boolean(base.canCloseCash);
  const isCashier = role === 'cashier';
  return {
    canDeleteTickets: Boolean(base.canDeleteTickets),
    canViewProfit,
    canManagePricing: Boolean(base.canManagePricing),
    canCloseCash,
    canManageTeam: Boolean(base.canManageTeam),
    canAccessCash: base.canAccessCash !== undefined
      ? Boolean(base.canAccessCash)
      : canCloseCash || canViewProfit,
    canCollectPayments: base.canCollectPayments !== undefined
      ? Boolean(base.canCollectPayments)
      : isCashier || canCloseCash || canViewProfit,
    canApplyDiscounts: base.canApplyDiscounts !== undefined
      ? Boolean(base.canApplyDiscounts)
      : canViewProfit,
  };
}

function planDefinition(
  user: UserAccount | null,
  plan?: PlanId | PlanDefinition
): PlanDefinition {
  if (typeof plan === 'string') return PLANS[plan] ?? PLANS.free_trial;
  return plan ?? PLANS[user?.plan ?? 'free_trial'] ?? PLANS.free_trial;
}

/**
 * Single source of truth for role and plan capabilities. Manager permissions
 * are grants from the owner; they are never inferred from a plan alone.
 */
export function resolvePermissions(
  user: UserAccount | null,
  plan?: PlanId | PlanDefinition
): AppPermissions {
  const definition = planDefinition(user, plan);
  const role = user?.role;
  const isOwner = role === 'owner';
  const isSuperAdmin = role === 'super_admin';
  const isPrivileged = isOwner || isSuperAdmin;
  const isCashier = role === 'cashier';
  const operational = normalizePermissions(user?.permissions, role);

  const canAccessCash = isPrivileged || operational.canAccessCash || operational.canCloseCash;
  const canViewFinancials = operational.canViewProfit || operational.canCloseCash;
  const canCollectPayment = isPrivileged || operational.canCollectPayments;
  const canApplyDiscounts = isPrivileged || operational.canApplyDiscounts;
  const canManageInventory = (isPrivileged || operational.canViewProfit) && definition.hasInventory;
  const canManageFleet = (isPrivileged || canViewFinancials) && definition.hasFleetLoyalty;
  const canExportReports = (isPrivileged || canViewFinancials) && definition.hasAdvancedReports;
  const canViewAudit = isPrivileged
    || canViewFinancials
    || operational.canManagePricing
    || operational.canDeleteTickets
    || operational.canManageTeam;

  const canAccessTab = (tab: OwnerTab): boolean => {
    if (!user) return false;
    if (isSuperAdmin) return true;
    if (tab === 'fleets' || tab === 'loyalty') return canManageFleet;
    if (tab === 'reports') return canExportReports;
    if (tab === 'audit') return canViewAudit;
    return true;
  };

  return {
    ...operational,
    canAccessCash,
    canApplyDiscounts,
    // Operational roles can update tickets, but deletion remains a separate grant.
    canManageTickets: isPrivileged || role === 'manager' || isCashier,
    canCollectPayment,
    canManageStations: isPrivileged,
    canManageBays: isPrivileged || (role === 'manager' && operational.canManageTeam),
    canManageInventory,
    canManageFleet,
    canExportReports,
    canUseCommissions: definition.hasCommissions
      && (isPrivileged || operational.canManageTeam || canViewFinancials),
    canViewAudit,
    canAccessWebmaster: isSuperAdmin,
    canAccessTab,
  };
}

export function hasPermissionForTab(
  user: UserAccount | null,
  plan: PlanId | PlanDefinition | undefined,
  tab: OwnerTab
): boolean {
  return resolvePermissions(user, plan).canAccessTab(tab);
}
