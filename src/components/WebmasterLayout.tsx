import { Suspense } from 'react';
import { MotionConfig } from 'framer-motion';
import { ShieldCheck, LogOut } from 'lucide-react';
import type { ReactNode } from 'react';
import type { PowerUpEvent, UserAccount } from '../types';
import type { AppTheme } from '../store/app/types';
import { EmailAvatar } from './EmailAvatar';
import { AppChunkFallback } from './AppChunkFallback';
import { PowerUpToast } from './PowerUpToast';
import { ThemeToggle } from './ThemeToggle';

export interface WebmasterLayoutProps {
  theme: AppTheme;
  currentUser: UserAccount;
  handleLogout: () => void;
  toast: PowerUpEvent | null;
  setToast: (toast: PowerUpEvent | null) => void;
  children: ReactNode;
}

export function WebmasterLayout({
  theme,
  currentUser,
  handleLogout,
  toast,
  setToast,
  children,
}: WebmasterLayoutProps) {
  return (
      <MotionConfig reducedMotion="user">
        <div className="webmaster-shell flex min-h-0 w-full min-w-0 flex-col overflow-hidden canvas-futuristic" data-theme={theme}>
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-slate-950 px-4 py-3 text-white shadow-lg sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-300/20 bg-sky-400/10 text-sky-300"><ShieldCheck className="h-5 w-5" /></span>
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-extrabold tracking-tight sm:text-base">LavePro CI <span className="font-medium text-slate-400">/ Webmaster</span></p>
                <p className="hidden truncate text-[0.6875rem] text-slate-400 sm:block">Administration centrale du réseau</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              <div className="hidden min-w-0 items-center gap-2 sm:flex">
                <EmailAvatar email={currentUser.email} name={currentUser.fullName} size={96} className="h-8 w-8 rounded-full border border-white/20 object-cover" />
                <span className="max-w-40 truncate text-xs font-semibold text-slate-200">{currentUser.fullName}</span>
              </div>
              <ThemeToggle variant="icon-dark" />
              <button type="button" onClick={handleLogout} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/15 px-2.5 text-xs font-semibold text-slate-200 transition hover:bg-white/10 sm:px-3">
                <LogOut className="h-3.5 w-3.5" /><span className="hidden sm:inline">Déconnexion</span>
              </button>
            </div>
          </header>

          <main className="min-h-0 min-w-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5 sm:py-6 lg:px-8 lg:py-8">
            <div className="mx-auto w-full max-w-[1600px]">
              <Suspense fallback={<AppChunkFallback />}>
                {children}
              </Suspense>
            </div>
          </main>
          <PowerUpToast event={toast} onDismiss={() => setToast(null)} />
        </div>
      </MotionConfig>
  );
}
