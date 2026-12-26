import { useEffect } from 'react';
import type { PowerUpEvent } from '../types';

/** Retire automatiquement le toast après 5 s. */
export function useAutoDismissToast(
  toast: PowerUpEvent | null,
  setToast: (toast: PowerUpEvent | null) => void
): void {
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(t);
  }, [toast]);
}
