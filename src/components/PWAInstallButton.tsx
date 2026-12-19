import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Download, Smartphone, Share, PlusSquare, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { MOTION_SPRING } from './MotionPrimitives';

interface Props {
  variant?: 'header' | 'sidebar' | 'banner';
  compact?: boolean;
}

export function PWAInstallButton({ variant = 'header', compact = false }: Props) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Hide automatically when already running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  // On desktop browsers that haven't fired beforeinstallprompt and aren't iOS,
  // still allow clicking in sidebar/banner or show compact button when installable/iOS
  const showTrigger = isInstallable || isIOS || variant !== 'header';
  if (!showTrigger) {
    return null;
  }

  const buttonClasses =
    variant === 'sidebar'
      ? 'w-full inline-flex items-center justify-center gap-2 rounded-xl border border-sky-400/35 bg-sky-500/15 px-3 py-2.5 text-xs font-bold text-sky-200 hover:bg-sky-500/25 transition-colors min-h-[42px]'
      : variant === 'banner'
        ? 'inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-md hover:bg-slate-800 transition-colors min-h-[40px] whitespace-nowrap shrink-0'
        : 'inline-flex items-center gap-1.5 rounded-xl border border-sky-300/80 bg-sky-50 px-2.5 sm:px-3 py-2 text-xs font-bold text-sky-800 hover:bg-sky-100 transition-colors min-h-[38px] whitespace-nowrap shrink-0';

  return (
    <>
      <motion.button
        type="button"
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.96 }}
        transition={MOTION_SPRING}
        onClick={() => void handleClick()}
        aria-label="Installer l’application LavePro CI"
        className={buttonClasses}
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>
          {isInstallable ? 'Installer l’app' : isIOS ? 'Installer sur iOS' : 'Installer l’app'}
        </span>
      </motion.button>

      {/* Guided installation modal (iOS Safari + Chromium manual fallback) */}
      <AnimatePresence>
        {showGuide && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowGuide(false)}
            className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-950/60 p-0 sm:p-4 backdrop-blur-sm no-print"
          >
            <motion.div
              initial={{ opacity: 0, y: 36, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 28, scale: 0.96 }}
              transition={MOTION_SPRING}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl surface-elevated p-5 pb-safe"
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200 sm:hidden" />
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-900 to-sky-700 text-sky-300 shadow-md">
                    <Smartphone className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-display text-base font-extrabold text-slate-900">
                      Installer LavePro CI
                    </h3>
                    <p className="text-xs text-slate-500">
                      Accès plein écran et hors ligne sur votre téléphone
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Fermer"
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {isIOS ? (
                <ol className="mt-4 space-y-3 text-sm text-slate-700">
                  <li className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-3">
                    <Share className="h-4 w-4 text-sky-700 shrink-0 mt-0.5" />
                    <span>
                      1. Appuyez sur le bouton <strong>Partager</strong> dans la barre Safari.
                    </span>
                  </li>
                  <li className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-3">
                    <PlusSquare className="h-4 w-4 text-sky-700 shrink-0 mt-0.5" />
                    <span>
                      2. Faites défiler puis sélectionnez <strong>Sur l’écran d’accueil</strong>.
                    </span>
                  </li>
                </ol>
              ) : (
                <ol className="mt-4 space-y-3 text-sm text-slate-700">
                  <li className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3">
                    1. Ouvrez le menu <strong>⋮</strong> de Chrome, Edge ou Samsung Internet.
                  </li>
                  <li className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3">
                    2. Touchez <strong>Installer l’application</strong> ou{' '}
                    <strong>Ajouter à l’écran d’accueil</strong>.
                  </li>
                </ol>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-5 w-full min-h-[46px] btn-dark-elevated rounded-xl py-2.5 text-sm font-bold text-white"
              >
                Compris
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
