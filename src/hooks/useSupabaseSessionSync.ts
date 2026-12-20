import { useEffect } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { saveSessionToIDB } from '../store/offlineDb';
import { saveSessionUserId } from '../store/erpStore';
import type { useAppActions } from '../store/app';

type AppActions = ReturnType<typeof useAppActions>;

interface UseSupabaseSessionSyncOptions {
  currentUserId: string | null;
  isOnline: boolean;
  setAuthSession: AppActions['setAuthSession'];
  setCurrentUserId: AppActions['setCurrentUserId'];
  signOut: AppActions['signOut'];
  setMobileMenuOpen: AppActions['setMobileMenuOpen'];
}

export function useSupabaseSessionSync({
  currentUserId,
  isOnline,
  setAuthSession,
  setCurrentUserId,
  signOut,
  setMobileMenuOpen,
}: UseSupabaseSessionSyncOptions): void {
  useEffect(() => {
    if (!isSupabaseConfigured || !isOnline || !supabase) return;
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (cancelled) return;
        setAuthSession(data.session);
        const remoteUserId = data.session?.user.id ?? null;
        if (!remoteUserId) return;
        if (remoteUserId !== currentUserId && !cancelled) {
          setCurrentUserId(remoteUserId);
          saveSessionUserId(remoteUserId);
          void saveSessionToIDB(remoteUserId);
          return;
        }
      } catch {
        // Keep the IndexedDB cache when the remote session is not ready.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentUserId, isOnline, setAuthSession, setCurrentUserId]);

  useEffect(() => {
    if (!supabase || typeof supabase.auth.onAuthStateChange !== 'function') return;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION' && !session) return;
      if (event === 'SIGNED_OUT') {
        signOut();
        saveSessionUserId(null);
        void saveSessionToIDB(null);
        setMobileMenuOpen(false);
        return;
      }
      setAuthSession(session);
    });
    return () => data.subscription?.unsubscribe();
  }, [setAuthSession, signOut, setMobileMenuOpen]);
}
