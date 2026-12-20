import { useEffect } from 'react';
import { SESSION_KEY } from '../store/erpStore';
import { saveSessionToIDB } from '../store/offlineDb';
import { isSupabaseConfigured } from '../lib/supabase';
import { signOutFromSupabase } from '../store/supabaseRepository';
import type { useAppRouter } from '../router';

type Navigate = ReturnType<typeof useAppRouter>['navigate'];

interface SessionStorageListenerDeps {
  signOut: () => void;
  setMobileMenuOpen: (open: boolean) => void;
  navigate: Navigate;
}

/**
 * Déconnecte l'application lorsque la session disparaît du stockage d'un autre
 * onglet (événement `storage` sur la clé de session).
 */
export function useSessionStorageListener({
  signOut,
  setMobileMenuOpen,
  navigate,
}: SessionStorageListenerDeps): void {
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== SESSION_KEY || event.newValue !== null) return;
      signOut();
      void saveSessionToIDB(null);
      setMobileMenuOpen(false);
      if (isSupabaseConfigured) void signOutFromSupabase().catch(() => undefined);
      navigate('/login', { replace: true });
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [navigate, signOut, setMobileMenuOpen]);
}
