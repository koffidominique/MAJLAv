import { motion } from 'framer-motion';
import { Contrast, Moon, Sun } from 'lucide-react';
import { useAppActions, useAppSelector } from '../store/app';
import { MOTION_SPRING } from './MotionPrimitives';

export interface ThemeToggleProps {
  variant?: 'icon' | 'icon-dark' | 'sidebar' | 'pill';
  className?: string;
}

export function ThemeToggle({ variant = 'icon', className = '' }: ThemeToggleProps) {
  const theme = useAppSelector((state) => state.ui.theme);
  const { setTheme } = useAppActions();
  const isDark = theme === 'dark';
  const isContrast = theme === 'contrast';
  const currentLabel = theme === 'light' ? 'Clair' : theme === 'dark' ? 'Sombre' : 'Contraste élevé';
  const actionLabel = theme === 'light'
    ? 'Activer le mode sombre'
    : theme === 'dark'
      ? 'Activer le mode contraste élevé'
      : 'Activer le mode clair';
  const label = `${currentLabel}. ${actionLabel}`;

  const toggle = () => setTheme(theme === 'light' ? 'dark' : theme === 'dark' ? 'contrast' : 'light');

  if (variant === 'sidebar') {
    return (
      <button
        type="button"
        onClick={toggle}
        aria-label={label}
        title={label}
        className={`w-full inline-flex items-center justify-between gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 ${className}`}
      >
        <span className="inline-flex items-center gap-2">
          {theme === 'contrast' ? (
            <Contrast className="h-3.5 w-3.5 text-amber-300" />
          ) : isDark ? (
            <Sun className="h-3.5 w-3.5 text-amber-300" />
          ) : (
            <Moon className="h-3.5 w-3.5 text-sky-300" />
          )}
          <span>{currentLabel}</span>
        </span>
        <span
          aria-hidden="true"
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
            isDark
              ? 'border-sky-400/50 bg-sky-500/80'
              : isContrast
                ? 'border-amber-400/60 bg-amber-400/80'
                : 'border-white/20 bg-white/15'
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
              isDark ? 'translate-x-4' : 'translate-x-0.5'
            }`}
          />
        </span>
      </button>
    );
  }

  if (variant === 'pill') {
    return (
      <motion.button
        type="button"
        whileTap={{ scale: 0.96 }}
        transition={MOTION_SPRING}
        onClick={toggle}
        aria-label={label}
        title={label}
        className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-slate-200 bg-white/90 px-3 py-1.5 text-xs font-bold text-slate-700 shadow-sm transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700 ${className}`}
      >
        {theme === 'contrast' ? (
          <Contrast className="h-4 w-4 text-amber-500" />
        ) : isDark ? (
          <Sun className="h-4 w-4 text-amber-400" />
        ) : (
          <Moon className="h-4 w-4 text-sky-600" />
        )}
        <span className="hidden sm:inline">{theme === 'contrast' ? 'Contraste' : currentLabel}</span>
      </motion.button>
    );
  }

  if (variant === 'icon-dark') {
    return (
      <motion.button
        type="button"
        whileTap={{ scale: 0.92 }}
        transition={MOTION_SPRING}
        onClick={toggle}
        aria-label={label}
        title={label}
        className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-white/5 text-slate-100 transition-colors hover:bg-white/15 ${className}`}
      >
        {theme === 'contrast' ? (
          <Contrast className="h-4 w-4 text-amber-300" />
        ) : isDark ? (
          <Sun className="h-4 w-4 text-amber-300" />
        ) : (
          <Moon className="h-4 w-4 text-sky-300" />
        )}
      </motion.button>
    );
  }

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.92 }}
      transition={MOTION_SPRING}
      onClick={toggle}
      aria-label={label}
      title={label}
      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white/80 text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/90 dark:text-amber-300 dark:hover:bg-slate-700 ${className}`}
    >
      {theme === 'contrast' ? (
        <Contrast className="h-4 w-4 text-amber-500" />
      ) : isDark ? (
        <Sun className="h-4 w-4 text-amber-400" />
      ) : (
        <Moon className="h-4 w-4 text-slate-600" />
      )}
    </motion.button>
  );
}
