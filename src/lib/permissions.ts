import { PLANS } from '../constants';
import type { OwnerTab } from '../router/types';
import type { ManagerPermissions, PlanDefinition, PlanId, UserAccount } from '../types';

export interface AppPermissions extends ManagerPermissions {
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

const OPERATIONAL_DEFAULTS: ManagerPermissions = {
  canDeleteTickets: false,
  canViewProfit: false,
  canManagePricing: false,
  canCloseCash: false,
  canManageTeam: false,
};

const OWNER_PERMISSIONS: ManagerPermissions = {
  canDeleteTickets: true,
  canViewProfit: true,
  canManagePricing: true,
  canCloseCash: true,
  canManageTeam: true,
};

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
  const operational: ManagerPermissions = isPrivileged
    ? { ...OWNER_PERMISSIONS }
    : { ...OPERATIONAL_DEFAULTS, ...(user?.permissions ?? {}) };

  const canViewFinancials = operational.canViewProfit || operational.canCloseCash;
  const canCollectPayment = isPrivileged || isCashier || canViewFinancials;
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
    if (tab === 'fleets') return canManageFleet;
    if (tab === 'reports') return canExportReports;
    if (tab === 'audit') return canViewAudit;
    return true;
  };

  return {
    ...operational,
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
