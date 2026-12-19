import { useMemo } from 'react';
import { resolvePermissions, type AppPermissions } from '../lib/permissions';
import type { PlanDefinition, PlanId, UserAccount } from '../types';

/** Central role/plan permission resolver for screens and action guards. */
export function usePermissions(
  user: UserAccount | null,
  plan?: PlanId | PlanDefinition
): AppPermissions {
  return useMemo(() => resolvePermissions(user, plan), [user, plan]);
}
