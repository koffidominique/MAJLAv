import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import App from './App.tsx';
import { initializeSupabaseAuth, shouldAwaitSupabaseAuth } from './lib/supabase';
import { queryClient } from './lib/queryClient';
import { AlertDialogProvider } from './components/ui/AlertDialogProvider';
import { initMonitoring } from './lib/monitoring.setup';
import { initWebVitals } from './lib/performance';
import './index.css';

// Initialise l'observabilité (driver Sentry si VITE_SENTRY_DSN est présent,
// sinon le driver console par défaut reste actif).
initMonitoring();
// Initialise la collecte des Web Vitals (LCP, CLS, INP, TTFB, FCP) et de la
// latence des RPC financières critiques.
initWebVitals();

const root = createRoot(document.getElementById('root')!);
const renderApp = (error: string | null = null) => root.render(
  <QueryClientProvider client={queryClient}>
    <AlertDialogProvider>
      <App initialAuthError={error} />
    </AlertDialogProvider>
  </QueryClientProvider>
);
const authInitialization = initializeSupabaseAuth();

if (shouldAwaitSupabaseAuth) {
  // Email callbacks must be consumed before App reads the hash route.
  root.render(<div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-300">Chargement de LavePro…</div>);
  void authInitialization
    .catch(() => ({ error: 'La vérification de votre session est momentanément indisponible.' }))
    .then((result) => renderApp(result.error));
} else {
  // Normal/offline startup must not wait for a network session refresh.
  renderApp();
  void authInitialization.catch(() => undefined);
}

// Register offline-first Service Worker for station usage without internet
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // Do not let the browser's HTTP cache hide a new worker after deployment.
    // Updating on load also lets an already-open PWA pick up the new shell.
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => registration.update())
      .catch(() => {
        // Service worker registration may be restricted in some preview frames.
      });
  });
}
