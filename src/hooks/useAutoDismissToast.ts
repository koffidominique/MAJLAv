import { useEffect } from 'react';
import type { PowerUpEvent } from '../types';

/** Retire automatiquement le toast « power-up » après 3,6 s. */
export function useAutoDismissToast(
  toast: PowerUpEvent | null,
  setToast: (toast: PowerUpEvent | null) => void
): void {
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(t);
  }, [toast]);
}
