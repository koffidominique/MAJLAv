import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Wifi,
  WifiOff,
  RefreshCw,
  HardDrive,
  CheckCircle2,
  Clock,
  X,
  Download,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import type { SyncQueueItem } from '../store/offlineDb';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { MOTION_SPRING } from './MotionPrimitives';

interface Props {
  isOnline: boolean;
  pendingCount: number;
  recentItems: SyncQueueItem[];
  syncing: boolean;
  lastSyncedAt: string | null;
  lastSavedAt: string | null;
  storageEngine: 'indexeddb' | 'localStorage';
  isPersistent: boolean;
  onSyncNow: () => void;
  onRetryItem?: (id: string) => void;
  onRetryAllFailed?: () => void;
  onDiscardItem?: (id: string) => void;
}

function formatTime(iso: string | null): string {
  if (!iso) return 'Jamais';
  try {
    return new Date(iso).toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export function OfflineSyncPanel({
  isOnline,
  pendingCount,
  recentItems,
  syncing,
  lastSyncedAt,
  lastSavedAt,
  storageEngine,
  isPersistent,
  onSyncNow,
  onRetryItem,
  onRetryAllFailed,
  onDiscardItem,
}: Props) {
  const [open, setOpen] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const hasProblem = recentItems.some((item) => item.status === 'conflict' || item.status === 'failed' || item.status === 'error');
  const statusTone = !isOnline
    ? 'bg-amber-50 border-amber-300/80 text-amber-800'
    : hasProblem
      ? 'bg-rose-50 border-rose-300/80 text-rose-800'
      : pendingCount > 0
        ? 'bg-sky-50 border-sky-300/80 text-sky-800'
        : 'bg-emerald-50 border-emerald-300/80 text-emerald-800';

  return (
    <>
      {/* Compact Trigger Button */}
      <motion.button
        type="button"
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.95 }}
        transition={MOTION_SPRING}
        onClick={() => setOpen(true)}
        aria-label="État de synchronisation locale"
        className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-colors min-h-[38px] ${statusTone}`}
      >
        {syncing ? (
          <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
        ) : isOnline ? (
          <Wifi className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
        )}
        <span className="hidden sm:inline">
          {!isOnline
            ? 'Hors ligne'
            : hasProblem
              ? 'Erreur de synchro'
              : syncing
                ? 'Synchronisation…'
                : pendingCount > 0
                  ? `${pendingCount} en attente`
                  : 'Synchronisé'}
        </span>
        {pendingCount > 0 && (
          <span className="sm:hidden font-mono text-[0.6875rem] font-extrabold tabular-nums">
            {pendingCount}
          </span>
        )}
      </motion.button>

      {/* Bottom Sheet (mobile) / Centered Dialog (desktop) */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 p-0 sm:p-4 backdrop-blur-sm no-print"
            onClick={() => setOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 40, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 32, scale: 0.96 }}
              transition={MOTION_SPRING}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl surface-elevated p-5 pb-safe max-h-[85vh] overflow-y-auto"
            >
              {/* Drag indicator on mobile */}
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200 sm:hidden" />

              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                      isOnline
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    {isOnline ? <Wifi className="h-5 w-5" /> : <WifiOff className="h-5 w-5" />}
                  </div>
                  <div>
                    <h2 className="font-display text-base font-extrabold text-slate-900">
                      {isOnline ? 'Station connectée' : 'Mode hors ligne actif'}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {isOnline
                        ? 'Sauvegarde locale + synchro automatique'
                        : 'Vos tickets sont enregistrés en sécurité sur l’appareil'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Fermer"
                  className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Storage Health Cards */}
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3">
                  <div className="flex items-center gap-1.5 text-[0.6875rem] font-semibold text-slate-500">
                    <HardDrive className="h-3.5 w-3.5 text-sky-600" />
                    Base locale
                  </div>
                  <p className="mt-1 font-display text-sm font-extrabold text-slate-900">
                    {storageEngine === 'indexeddb' ? 'IndexedDB' : 'LocalStorage'}
                  </p>
                  <p className="mt-0.5 text-[0.6875rem] text-slate-500 flex items-center gap-1">
                    {isPersistent && <ShieldCheck className="h-3 w-3 text-emerald-600" />}
                    {isPersistent ? 'Stockage protégé' : 'Sauvegarde active'}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3">
                  <div className="flex items-center gap-1.5 text-[0.6875rem] font-semibold text-slate-500">
                    <Clock className="h-3.5 w-3.5 text-sky-600" />
                    File d’attente
                  </div>
                  <p className="mt-1 font-mono text-lg font-extrabold text-slate-900 tabular-nums leading-tight">
                    {pendingCount}
                  </p>
                  <p className="text-[0.6875rem] text-slate-500">
                    Sauvé : {formatTime(lastSavedAt)}
                  </p>
                </div>
              </div>

              {/* Manual Sync Trigger */}
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                disabled={!isOnline || syncing}
                onClick={onSyncNow}
                className="mt-4 w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-2xl btn-primary-elevated px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
                {syncing
                  ? 'Synchronisation en cours…'
                  : isOnline
                    ? 'Synchroniser maintenant'
                    : 'En attente de réseau internet'}
              </motion.button>

              {lastSyncedAt && (
                <p className="mt-2 text-center text-[0.6875rem] text-slate-500">
                  Dernière synchronisation : <strong className="text-slate-700">{formatTime(lastSyncedAt)}</strong>
                </p>
              )}

              {recentItems.some((item) => item.status === 'error' || item.status === 'failed' || item.status === 'retry') && onRetryAllFailed && (
                <button
                  type="button"
                  onClick={onRetryAllFailed}
                  disabled={!isOnline || syncing}
                  className="mt-3 w-full rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 disabled:opacity-50"
                >
                  Rejouer les opérations en erreur
                </button>
              )}

              {/* Install PWA action inside panel (mobile-friendly) */}
              {!isInstalled && (isInstallable || isIOS) && (
                <div className="mt-4 rounded-2xl border border-sky-200 bg-sky-50/80 p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900">Installer sur le téléphone</p>
                    <p className="text-[0.6875rem] text-slate-600">
                      Accès rapide en plein écran sans internet.
                    </p>
                  </div>
                  {isInstallable ? (
                    <button
                      type="button"
                      onClick={() => void install()}
                      className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Installer
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowIOSGuide((v) => !v)}
                      className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Guide iOS
                    </button>
                  )}
                </div>
              )}

              {showIOSGuide && (
                <div className="mt-2 rounded-2xl border border-slate-200 bg-white p-3 text-xs text-slate-700">
                  1. Appuyez sur le bouton <strong>Partager</strong> dans Safari.
                  <br />
                  2. Choisissez <strong>Sur l’écran d’accueil</strong> pour ouvrir LavePro CI comme une app mobile.
                </div>
              )}

              {/* Recent Journal Entries */}
              <div className="mt-5">
                <h3 className="text-xs font-bold text-slate-700 mb-2">
                  Journal local récent
                </h3>
                {recentItems.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 py-4 text-center text-xs text-slate-500">
                    Toutes vos opérations sont sauvegardées dans IndexedDB.
                  </p>
                ) : (
                  <ul className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                    {recentItems.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-white px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {item.status === 'syncing' || item.status === 'processing' ? (
                            <RefreshCw className="h-3.5 w-3.5 animate-spin text-sky-600 shrink-0" />
                          ) : item.status === 'synced' ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                          ) : item.status === 'conflict' ? (
                            <AlertCircle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                          ) : item.status === 'error' || item.status === 'failed' ? (
                            <AlertCircle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                          ) : (
                            <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <span className="block truncate font-medium text-slate-800">{item.label}</span>
                            {item.lastError && (item.status === 'error' || item.status === 'failed' || item.status === 'conflict') && (
                              <span className="block truncate text-[0.625rem] text-rose-600">
                                {item.status === 'conflict' ? 'Conflit : ' : item.status === 'failed' ? 'Échec définitif : ' : ''}
                                {item.lastError}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-[0.625rem] text-slate-500 tabular-nums">
                          {formatTime(item.createdAt)}
                        </span>
                        {(item.status === 'error' || item.status === 'failed' || item.status === 'conflict' || item.status === 'retry') && (
                          <span className="flex shrink-0 items-center gap-1">
                            {onRetryItem && item.status !== 'conflict' && (
                              <button
                                type="button"
                                onClick={() => onRetryItem(item.id)}
                                title={item.lastError ?? 'Erreur de synchronisation'}
                                disabled={syncing}
                                className="rounded-md bg-sky-100 px-2 py-1 text-[0.625rem] font-bold text-sky-700 disabled:opacity-50"
                              >
                                Réessayer
                              </button>
                            )}
                            {onDiscardItem && (
                              <button
                                type="button"
                                onClick={() => onDiscardItem(item.id)}
                                disabled={syncing}
                                className="rounded-md bg-slate-100 px-2 py-1 text-[0.625rem] font-bold text-slate-600 disabled:opacity-50"
                              >
                                Retirer
                              </button>
                            )}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
