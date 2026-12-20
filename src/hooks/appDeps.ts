import type { useAppActions } from '../store/app';
import type { useAppRouter } from '../router';
import type { PowerUpEvent } from '../types';

/**
 * Shared primitive dependency types for the domain hooks extracted from
 * AppContent. Every hook declares its own typed dependency interface built
 * from these primitives plus its own domain values — never a whole-app bag.
 */

/** Toast dispatcher; AppContent owns the toast state and renders PowerUpToast. */
export type FireToast = (
  label: string,
  sublabel: string,
  tone?: PowerUpEvent['tone'],
  icon?: PowerUpEvent['icon']
) => void;

/** Action creators from `useAppActions`; hooks list only the fields they use. */
export type AppActions = ReturnType<typeof useAppActions>;

/** Router navigation function type used by auth/session hooks. */
export type NavigateFn = ReturnType<typeof useAppRouter>['navigate'];

/** Lock registry shared by cash and ticket financial operations. */
export type FinanceLockRef = { current: Set<string> };
