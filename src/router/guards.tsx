import { useEffect, type ReactNode } from 'react';
import type { PlanId, UserAccount } from '../types';
import { useAppRouter } from './AppRouter';
import type { AppRoute, OwnerTab } from './types';
import { hasPermissionForTab } from '../lib/permissions';
import { usePermissions } from '../hooks/usePermissions';

export type RouteGuardName = 'auth' | 'onboarding' | 'plan' | 'webmaster';
type GuardChildren = ReactNode | (() => ReactNode);

function renderChildren(children?: GuardChildren): ReactNode {
  if (typeof children === 'function') return children();
  return children ?? null;
}

export const PRO_ONLY_TABS: ReadonlySet<OwnerTab> = new Set(['fleets', 'loyalty', 'reports']);

export function hasPlanAccess(user: UserAccount | null, tab: OwnerTab): boolean {
  return hasPermissionForTab(user, user?.plan, tab);
}

export function needsOnboarding(user: UserAccount | null, stationCount: number): boolean {
  return user?.role === 'owner' && (!user.onboardingCompleted || stationCount === 0);
}

/** Evaluate guards in one place so deep links cannot bypass them. */
export function getRouteGuard(
  route: AppRoute,
  currentUser: UserAccount | null,
  stationCount: number
): RouteGuardName | null {
  if (route.name === 'webmaster' && currentUser?.role !== 'super_admin') return 'webmaster';
  if (route.name === 'app') {
    if (!currentUser) return 'auth';
    if (needsOnboarding(currentUser, stationCount)) return 'onboarding';
    if (!hasPlanAccess(currentUser, route.tab)) return 'plan';
  }
  return null;
}

export function Redirect({ to, replace = true }: { to: string; replace?: boolean }) {
  const { navigate } = useAppRouter();
  useEffect(() => navigate(to, { replace }), [navigate, to, replace]);
  return null;
}

export function AuthGuard({
  currentUser,
  children,
  fallback = <Redirect to="/login" />,
}: {
  currentUser: UserAccount | null;
  children: GuardChildren;
  fallback?: GuardChildren;
}) {
  return currentUser ? renderChildren(children) : renderChildren(fallback);
}

export function OnboardingGuard({
  currentUser,
  stationCount,
  children,
  fallback,
}: {
  currentUser: UserAccount | null;
  stationCount: number;
  children: GuardChildren;
  fallback?: GuardChildren;
}) {
  return renderChildren(needsOnboarding(currentUser, stationCount) ? fallback : children);
}

export function PlanGuard({
  currentUser,
  tab,
  children,
  fallback = <Redirect to="/app/subscription" />,
}: {
  currentUser: UserAccount | null;
  tab: OwnerTab;
  children: GuardChildren;
  fallback?: GuardChildren;
}) {
  const permissions = usePermissions(currentUser);
  return renderChildren(permissions.canAccessTab(tab) ? children : fallback);
}

export function WebmasterGuard({
  currentUser,
  children,
  fallback = <Redirect to="/login" />,
}: {
  currentUser: UserAccount | null;
  children: GuardChildren;
  fallback?: GuardChildren;
}) {
  const permissions = usePermissions(currentUser);
  return renderChildren(permissions.canAccessWebmaster ? children : fallback);
}

export function canAccessPlan(plan: PlanId): boolean {
  return plan === 'pro';
}
