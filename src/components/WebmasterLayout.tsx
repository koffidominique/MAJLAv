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
        <div className="webmaster-shell flex min-h-0 w-full min-w-0 overflow-hidden canvas-futuristic" data-theme={theme}>
          <aside className="hidden md:flex w-64 min-h-0 flex-col sidebar-obsidian text-white shrink-0">
          <div className="px-6 py-5 border-b border-white/10">
            <span className="font-display text-lg font-extrabold tracking-tight">LavePro CI</span>
            <p className="text-xs text-sky-300 mt-0.5">Espace Webmaster</p>
          </div>
          <nav className="min-h-0 flex-1 overflow-y-auto p-4 space-y-1">
            <div className="flex items-center gap-2.5 rounded-lg bg-white/10 px-3.5 py-2.5 text-sm font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-amber-300" />
              <span>Administration réseau</span>
            </div>
          </nav>
          <div className="p-4 border-t border-white/10 space-y-3">
            <div className="flex items-center gap-3">
              <EmailAvatar
                email={currentUser.email}
                name={currentUser.fullName}
                size={96}
                className="h-9 w-9 rounded-full object-cover border border-white/20"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate">{currentUser.fullName}</p>
                <p className="text-[0.6875rem] text-slate-400 truncate">{currentUser.email}</p>
              </div>
            </div>
            <ThemeToggle variant="sidebar" />
            <button
              type="button"
              onClick={handleLogout}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
            >
              <LogOut className="h-3.5 w-3.5" />
              Déconnexion
            </button>
          </div>
        </aside>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="md:hidden flex shrink-0 items-center justify-between px-4 py-3 bg-slate-900 text-white">
            <span className="font-display text-base font-extrabold">LavePro CI · Admin</span>
            <div className="flex items-center gap-2">
              <ThemeToggle variant="icon-dark" />
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1 rounded-md border border-white/20 px-2.5 py-1.5 text-xs font-medium"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sortir
              </button>
            </div>
          </header>

          <main className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
            <Suspense fallback={<AppChunkFallback />}>
            {children}
            </Suspense>
          </main>
        </div>

        <PowerUpToast event={toast} onDismiss={() => setToast(null)} />
        </div>
      </MotionConfig>
  );
}
