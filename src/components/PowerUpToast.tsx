import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Info, Sparkles, AlertTriangle, CarFront, WalletCards, Settings2, X } from 'lucide-react';
import type { PowerUpEvent } from '../types';
import { MOTION_SPRING } from './MotionPrimitives';

interface Props {
  event: PowerUpEvent | null;
  onDismiss: () => void;
}

export function PowerUpToast({ event, onDismiss }: Props) {
  const toneStyles = event
    ? {
        success: 'surface-elevated border-emerald-300/80 text-slate-900',
        info: 'surface-elevated-sky text-slate-900',
        warning: 'surface-elevated-amber text-slate-900',
        upgrade: 'surface-obsidian text-white',
      }[event.tone]
    : '';

  const iconBg = event
    ? {
        success: 'bg-emerald-100 text-emerald-700',
        info: 'bg-sky-100 text-sky-700',
        warning: 'bg-amber-100 text-amber-700',
        upgrade: 'bg-amber-400/20 text-amber-300',
      }[event.tone]
    : '';

  const categoryIcons = {
    wash: CarFront,
    cash: WalletCards,
    settings: Settings2,
  } as const;

  const toneIcon =
    event?.tone === 'success'
      ? CheckCircle2
      : event?.tone === 'warning'
        ? AlertTriangle
        : event?.tone === 'upgrade'
          ? Sparkles
          : Info;
  const Icon = event?.icon ? categoryIcons[event.icon] : toneIcon;

  return (
    <AnimatePresence>
      {event && (
        <motion.div
          key={event.id}
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: 28, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 18, scale: 0.92 }}
          transition={MOTION_SPRING}
          className={`fixed top-[4.5rem] left-3 right-3 sm:left-auto sm:right-5 sm:top-20 z-50 flex sm:max-w-sm items-center gap-3 rounded-2xl px-4 py-3.5 no-print ${toneStyles}`}
        >
          <motion.div
            initial={{ rotate: -18, scale: 0.7 }}
            animate={{ rotate: 0, scale: 1 }}
            transition={{ ...MOTION_SPRING, delay: 0.05 }}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconBg}`}
          >
            <Icon className="h-5 w-5" />
          </motion.div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold leading-tight">{event.label}</p>
            <p
              className={`mt-0.5 text-xs leading-snug ${
                event.tone === 'upgrade' ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              {event.sublabel}
            </p>
          </div>
          <motion.button
            type="button"
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={onDismiss}
            aria-label="Fermer la notification"
            className={`rounded-lg p-1.5 transition-colors ${
              event.tone === 'upgrade'
                ? 'text-slate-400 hover:bg-white/10 hover:text-white'
                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
            }`}
          >
            <X className="h-4 w-4" />
          </motion.button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
