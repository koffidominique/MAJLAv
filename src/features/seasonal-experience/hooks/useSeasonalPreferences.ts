import { useCallback, useState } from 'react';

const STORAGE_KEY = 'majlav-seasonal-effects-enabled';

function readPreference(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function useSeasonalPreferences() {
  const [enabled, setEnabled] = useState(readPreference);
  const toggle = useCallback(() => {
    setEnabled((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(STORAGE_KEY, String(next));
      } catch {
        // Decoration preferences are best-effort and never block the app.
      }
      return next;
    });
  }, []);
  return { enabled, toggle };
}
