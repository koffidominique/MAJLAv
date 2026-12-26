import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { completeAuthCallback, prepareAuthCallback, type PreparedAuthCallback } from './authCallback';

const env = import.meta.env as Record<string, string | undefined> | undefined;
const supabaseUrl = env?.VITE_SUPABASE_URL;
const supabaseAnonKey = env?.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith('https://') &&
    !supabaseUrl.includes('VOTRE_PROJET') &&
    !supabaseAnonKey.includes('VOTRE_CLE_ANON')
);

const preparedAuthCallback: PreparedAuthCallback | null =
  typeof window !== 'undefined' ? prepareAuthCallback(window.location.href) : null;

function replaceBrowserUrl(href: string): void {
  if (typeof window === 'undefined' || href === window.location.href) return;
  try {
    window.history.replaceState(window.history.state, '', href);
  } catch {
    // Some embedded previews restrict history updates. Auth can still complete;
    // the route will be restored on the next navigation in that case.
  }
}

// Normalize legacy hash-route callbacks before GoTrue reads location.href.
if (preparedAuthCallback) replaceBrowserUrl(preparedAuthCallback.href);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        // The app uses the implicit email flow so a recovery link also works
        // when it is opened on another device. Initialization is controlled by
        // main.tsx so the final hash route is restored before React mounts.
        flowType: 'implicit',
        skipAutoInitialize: true,
      },
    })
  : null;

export const shouldAwaitSupabaseAuth = Boolean(
  preparedAuthCallback?.hasAuthCallback || preparedAuthCallback?.target
);

export interface AuthInitializationResult {
  error: string | null;
}

let authInitialization: Promise<AuthInitializationResult> | null = null;

/** Initialize Auth once and consume email credentials without losing #/ routes. */
export function initializeSupabaseAuth(): Promise<AuthInitializationResult> {
  if (!supabase || !preparedAuthCallback || typeof window === 'undefined') {
    return Promise.resolve({ error: null });
  }
  if (authInitialization) return authInitialization;

  authInitialization = supabase.auth
    .initialize()
    .then((result) => {
      const completed = completeAuthCallback(
        preparedAuthCallback,
        window.location.href,
        result.error?.message ?? null
      );
      replaceBrowserUrl(completed.href);
      return { error: completed.error ? 'Le lien de confirmation est invalide ou expiré.' : null };
    })
    .catch(() => {
      const completed = completeAuthCallback(
        preparedAuthCallback,
        window.location.href,
        'Auth initialization failed'
      );
      replaceBrowserUrl(completed.href);
      return { error: 'La vérification de votre session est momentanément indisponible.' };
    });
  return authInitialization;
}
