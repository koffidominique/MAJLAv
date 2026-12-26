import { useEffect, useMemo, useState } from 'react';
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
  AlertTriangle,
  Layers,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { SyncQueueItem } from '../store/offlineDb';
import {
  SYNC_ACTION_LABELS,
  SYNC_ENTITY_LABELS,
  formatPendingAge,
  getSyncItemAmountFcfa,
  isPendingSyncStatus,
  isProblemSyncStatus,
  summarizePendingSyncQueue,
} from '../store/syncQueueSummary';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { MOTION_SPRING } from './MotionPrimitives';

type JournalFilter = 'all' | 'pending' | 'problems' | 'synced';

interface Props {
  isOnline: boolean;
  pendingCount: number;
  pendingItems?: SyncQueueItem[];
  recentItems: SyncQueueItem[];
  syncing: boolean;
  lastSyncedAt: string | null;
  lastSavedAt: string | null;
  storageEngine: 'indexeddb' | 'localStorage';
  isPersistent: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideWhenIdle?: boolean;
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

function formatFcfa(amount: number): string {
  return `${Math.round(amount).toLocaleString('fr-FR')} FCFA`;
}

export function OfflineSyncPanel({
  isOnline,
  pendingCount,
  pendingItems,
  recentItems,
  syncing,
  lastSyncedAt,
  lastSavedAt,
  storageEngine,
  isPersistent,
  open: controlledOpen,
  onOpenChange,
  hideWhenIdle = false,
  onSyncNow,
  onRetryItem,
  onRetryAllFailed,
  onDiscardItem,
}: Props) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [filter, setFilter] = useState<JournalFilter>('all');
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  // Prefer the full pending queue from IndexedDB so items beyond the 50-row recent window are never missed.
  const queueSource = useMemo(() => {
    const map = new Map<string, SyncQueueItem>();
    for (const item of pendingItems ?? []) map.set(item.id, item);
    for (const item of recentItems) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    return Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [pendingItems, recentItems]);

  const summary = useMemo(() => summarizePendingSyncQueue(queueSource), [queueSource]);
  const effectivePendingCount = Math.max(pendingCount, summary.total);
  const hasProblem = summary.hasProblems;

  const syncedItemsCount = useMemo(
    () => queueSource.filter((item) => item.status === 'synced').length,
    [queueSource]
  );

  const filteredItems = useMemo(() => {
    switch (filter) {
      case 'pending':
        return queueSource.filter((item) => isPendingSyncStatus(item.status));
      case 'problems':
        return queueSource.filter((item) => isProblemSyncStatus(item.status));
      case 'synced':
        return queueSource.filter((item) => item.status === 'synced');
      default:
        return queueSource;
    }
  }, [queueSource, filter]);

  const statusTone = !isOnline
    ? 'bg-amber-50 border-amber-300/80 text-amber-800'
    : hasProblem
      ? 'bg-rose-50 border-rose-300/80 text-rose-800'
      : effectivePendingCount > 0
        ? 'bg-sky-50 border-sky-300/80 text-sky-800'
        : 'bg-emerald-50 border-emerald-300/80 text-emerald-800';

  const dbLabel = storageEngine === 'indexeddb' ? 'IndexedDB' : 'LocalStorage';
  const problemCount =
    summary.byStatus.retryableError + summary.byStatus.conflict + summary.byStatus.failed;
  const activeSyncCount = summary.byStatus.syncing;
  const queuedCount = summary.byStatus.pending;

  const queueDetails: string[] = [];
  if (queuedCount > 0) queueDetails.push(`${queuedCount} en file`);
  if (activeSyncCount > 0) queueDetails.push(`${activeSyncCount} en cours`);
  if (summary.byStatus.retryableError > 0) {
    queueDetails.push(`${summary.byStatus.retryableError} à réessayer`);
  }
  if (summary.byStatus.conflict > 0) {
    queueDetails.push(`${summary.byStatus.conflict} conflit${summary.byStatus.conflict > 1 ? 's' : ''}`);
  }
  if (summary.byStatus.failed > 0) {
    queueDetails.push(`${summary.byStatus.failed} échec${summary.byStatus.failed > 1 ? 's' : ''}`);
  }
  const queueBreakdownText =
    queueDetails.length > 0
      ? queueDetails.join(' · ')
      : effectivePendingCount > 0
        ? `${effectivePendingCount} en attente`
        : 'File vide';

  const primaryLabel = !isOnline
    ? 'Hors ligne'
    : hasProblem
      ? `${problemCount} erreur${problemCount > 1 ? 's' : ''} file`
      : syncing || activeSyncCount > 0
        ? 'Synchro…'
        : effectivePendingCount > 0
          ? `${effectivePendingCount} en file`
          : 'Synchronisé';

  const secondaryLabel =
    queueDetails.length > 0
      ? `${dbLabel} · ${queueDetails.slice(0, 2).join(' · ')}`
      : effectivePendingCount > 0
        ? `${dbLabel} · ${effectivePendingCount} en attente`
        : lastSyncedAt
          ? `${dbLabel} · file vide (${formatTime(lastSyncedAt)})`
          : `${dbLabel} · file vide`;

  const tooltipLabel = `${primaryLabel} — ${dbLabel} : ${queueBreakdownText}${
    lastSyncedAt ? ` · dernière synchro ${formatTime(lastSyncedAt)}` : ''
  }`;

  const showTrigger =
    !hideWhenIdle || !isOnline || hasProblem || syncing || effectivePendingCount > 0;

  return (
    <>
      {/* Detailed Top-Bar Queue Status Trigger */}
      {showTrigger && (
      <motion.button
        type="button"
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.96 }}
        transition={MOTION_SPRING}
        onClick={() => setOpen(true)}
        title={tooltipLabel}
        aria-label={tooltipLabel}
        className={`inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left whitespace-nowrap shrink-0 transition-colors min-h-[40px] ${statusTone}`}
      >
        <span className="relative flex h-4 w-4 shrink-0 items-center justify-center">
          {syncing || activeSyncCount > 0 ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
          ) : hasProblem ? (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          ) : isOnline ? (
            <Wifi className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
          )}
        </span>
        <span className="hidden md:flex flex-col leading-tight min-w-0">
          <span className="flex items-center gap-1.5 text-[0.6875rem] font-extrabold tabular-nums">
            <span>{primaryLabel}</span>
            {syncedItemsCount > 0 && effectivePendingCount === 0 && !hasProblem && isOnline && (
              <span className="rounded bg-emerald-100/90 px-1 py-0.5 text-[0.5625rem] font-bold text-emerald-800">
                {syncedItemsCount} ok
              </span>
            )}
          </span>
          <span className="text-[0.625rem] font-medium opacity-80 tabular-nums max-w-[180px] truncate">
            {secondaryLabel}
          </span>
        </span>
        <span className="hidden sm:inline md:hidden text-xs font-bold tabular-nums">
          {primaryLabel}
        </span>
        {(effectivePendingCount > 0 || problemCount > 0) && (
          <span
            className={`sm:hidden rounded-full px-1.5 py-0.5 font-mono text-[0.625rem] font-extrabold tabular-nums ${
              hasProblem
                ? 'bg-rose-600 text-white'
                : !isOnline
                  ? 'bg-amber-600 text-white'
                  : 'bg-sky-700 text-white'
            }`}
          >
            {hasProblem ? problemCount : effectivePendingCount}
          </span>
        )}
      </motion.button>
      )}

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
              role="dialog"
              aria-modal="true"
              aria-label="Résumé de synchronisation hors ligne"
              initial={{ opacity: 0, y: 40, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 32, scale: 0.96 }}
              transition={MOTION_SPRING}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl surface-elevated p-5 pb-safe max-h-[88vh] overflow-y-auto"
            >
              {/* Drag indicator on mobile */}
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200 sm:hidden" />

              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                      !isOnline
                        ? 'bg-amber-100 text-amber-700'
                        : hasProblem
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {!isOnline ? (
                      <WifiOff className="h-5 w-5" />
                    ) : hasProblem ? (
                      <AlertTriangle className="h-5 w-5" />
                    ) : (
                      <Wifi className="h-5 w-5" />
                    )}
                  </div>
                  <div>
                    <h2 className="font-display text-base font-extrabold text-slate-900">
                      {!isOnline
                        ? 'Mode hors ligne actif'
                        : hasProblem
                          ? 'Opérations à vérifier'
                          : 'Station connectée'}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {isOnline
                        ? `Sauvegarde ${dbLabel} + synchronisation automatique`
                        : `Vos opérations sont conservées dans ${dbLabel}`}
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
              <div className="mt-4 grid grid-cols-3 gap-2">
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3">
                  <div className="flex items-center gap-1 text-[0.6875rem] font-semibold text-slate-500">
                    <HardDrive className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                    <span className="truncate">Stockage</span>
                  </div>
                  <p className="mt-1 font-display text-sm font-extrabold text-slate-900 truncate">
                    {dbLabel}
                  </p>
                  <p className="mt-0.5 text-[0.625rem] text-slate-500 flex items-center gap-1 truncate">
                    {isPersistent && <ShieldCheck className="h-3 w-3 text-emerald-600 shrink-0" />}
                    {isPersistent ? 'Protégé' : 'Actif'}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3">
                  <div className="flex items-center gap-1 text-[0.6875rem] font-semibold text-slate-500">
                    <Clock className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                    <span className="truncate">En attente</span>
                  </div>
                  <p className="mt-1 font-mono text-lg font-extrabold text-slate-900 tabular-nums leading-tight">
                    {effectivePendingCount}
                  </p>
                  <p className="text-[0.625rem] text-slate-500 truncate">
                    Sauvé : {formatTime(lastSavedAt)}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3">
                  <div className="flex items-center gap-1 text-[0.6875rem] font-semibold text-slate-500">
                    <Layers className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                    <span className="truncate">Plus ancienne</span>
                  </div>
                  <p className="mt-1 font-display text-sm font-extrabold text-slate-900 tabular-nums truncate">
                    {summary.oldestCreatedAt ? formatPendingAge(summary.oldestCreatedAt) : 'Aucune'}
                  </p>
                  <p className="mt-0.5 text-[0.625rem] text-slate-500 truncate">
                    {summary.oldestCreatedAt ? formatTime(summary.oldestCreatedAt) : 'À jour'}
                  </p>
                </div>
              </div>

              {/* Detailed Pending Transactions Summary */}
              <section className="mt-4 rounded-2xl border border-slate-200/90 bg-white p-3.5">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <h3 className="text-xs font-extrabold text-slate-900">
                    File d’attente ({dbLabel})
                  </h3>
                  {summary.total > 0 && (
                    <span className="text-[0.6875rem] font-semibold text-slate-500 tabular-nums">
                      {summary.byAction.create} créa. · {summary.byAction.update} modif. · {summary.byAction.delete} supp.
                    </span>
                  )}
                </div>

                {summary.total === 0 ? (
                  <div className="flex items-center gap-2 rounded-xl bg-emerald-50/80 px-3 py-2.5 text-xs font-medium text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>Aucune transaction en attente dans {dbLabel}.</span>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* Status breakdown */}
                    <div className="grid grid-cols-4 gap-1.5 text-center">
                      <div className="rounded-xl bg-sky-50 px-2 py-2 border border-sky-100">
                        <p className="font-mono text-sm font-extrabold text-sky-900 tabular-nums">
                          {summary.byStatus.pending}
                        </p>
                        <p className="text-[0.625rem] font-semibold text-sky-700">En file</p>
                      </div>
                      <div className="rounded-xl bg-slate-50 px-2 py-2 border border-slate-200/80">
                        <p className="font-mono text-sm font-extrabold text-slate-800 tabular-nums">
                          {summary.byStatus.syncing}
                        </p>
                        <p className="text-[0.625rem] font-semibold text-slate-600">En cours</p>
                      </div>
                      <div className="rounded-xl bg-amber-50 px-2 py-2 border border-amber-200/80">
                        <p className="font-mono text-sm font-extrabold text-amber-800 tabular-nums">
                          {summary.byStatus.retryableError + summary.byStatus.conflict}
                        </p>
                        <p className="text-[0.625rem] font-semibold text-amber-700">
                          {summary.byStatus.conflict > 0 ? 'Conflit/Err.' : 'À rejouer'}
                        </p>
                      </div>
                      <div className="rounded-xl bg-rose-50 px-2 py-2 border border-rose-200/80">
                        <p className="font-mono text-sm font-extrabold text-rose-800 tabular-nums">
                          {summary.byStatus.failed}
                        </p>
                        <p className="text-[0.625rem] font-semibold text-rose-700">Échec</p>
                      </div>
                    </div>

                    {/* Entity breakdown */}
                    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50/50">
                      {summary.byEntity.map((group) => (
                        <li
                          key={group.entity}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-semibold text-slate-800 truncate">{group.label}</span>
                            <span className="font-mono text-[0.6875rem] font-bold text-slate-500 tabular-nums">
                              ×{group.count}
                            </span>
                          </div>
                          {group.amountFcfa !== null && (
                            <span className="font-mono text-[0.6875rem] font-bold text-slate-700 tabular-nums shrink-0">
                              {formatFcfa(group.amountFcfa)}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>

                    {/* Secondary metadata (next retry / follow-ups) */}
                    {(summary.nextRetryAt || summary.followUpCount > 0 || summary.pendingTicketCount > 0) && (
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[0.6875rem] text-slate-600">
                        {summary.pendingTicketCount > 0 && summary.pendingTicketNetFcfa > 0 && (
                          <span>
                            Tickets en attente :{' '}
                            <strong className="font-mono text-slate-900 tabular-nums">
                              {formatFcfa(summary.pendingTicketNetFcfa)}
                            </strong>
                          </span>
                        )}
                        {summary.nextRetryAt && (
                          <span>
                            Prochaine tentative :{' '}
                            <strong className="text-amber-800">{formatTime(summary.nextRetryAt)}</strong>
                          </span>
                        )}
                        {summary.followUpCount > 0 && (
                          <span>
                            <strong className="text-slate-800">{summary.followUpCount}</strong> modif. en file secondaire
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </section>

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

              {queueSource.some((item) => item.status === 'error' || item.status === 'failed' || item.status === 'retry') && onRetryAllFailed && (
                <button
                  type="button"
                  onClick={onRetryAllFailed}
                  disabled={!isOnline || syncing}
                  className="mt-3 w-full rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 disabled:opacity-50"
                >
                  Rejouer les opérations en erreur ({summary.byStatus.retryableError + summary.byStatus.failed})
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

              {/* Filterable Journal Entries */}
              <div className="mt-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <h3 className="text-xs font-extrabold text-slate-700">
                    Journal des opérations ({filteredItems.length})
                  </h3>
                  <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-[0.625rem] font-bold">
                    {(
                      [
                        { id: 'all', label: 'Toutes', count: queueSource.length },
                        { id: 'pending', label: 'En attente', count: summary.total },
                        {
                          id: 'problems',
                          label: 'Erreurs',
                          count: summary.byStatus.retryableError + summary.byStatus.conflict + summary.byStatus.failed,
                        },
                        { id: 'synced', label: 'OK', count: syncedItemsCount },
                      ] as Array<{ id: JournalFilter; label: string; count: number }>
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setFilter(tab.id)}
                        className={`rounded-md px-2 py-1 transition-colors tabular-nums ${
                          filter === tab.id
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-500 hover:text-slate-700'
                        }`}
                      >
                        {tab.label} ({tab.count})
                      </button>
                    ))}
                  </div>
                </div>

                {filteredItems.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 py-4 text-center text-xs text-slate-500">
                    {filter === 'all'
                      ? `Toutes vos opérations sont sauvegardées sur ${dbLabel}.`
                      : 'Aucune opération dans cette catégorie.'}
                  </p>
                ) : (
                  <ul className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {filteredItems.map((item) => {
                      const amountFcfa = item.action === 'delete' ? null : getSyncItemAmountFcfa(item);
                      const isErrorState = isProblemSyncStatus(item.status);
                      const isExpanded = expandedItemId === item.id;
                      const maxRetries = item.maxRetries ?? 5;

                      return (
                        <li
                          key={item.id}
                          className={`rounded-xl border bg-white px-3 py-2 text-xs ${
                            item.status === 'conflict'
                              ? 'border-amber-200'
                              : isErrorState
                                ? 'border-rose-200'
                                : 'border-slate-100'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2 min-w-0 flex-1">
                              {item.status === 'syncing' || item.status === 'processing' ? (
                                <RefreshCw className="mt-0.5 h-3.5 w-3.5 animate-spin text-sky-600 shrink-0" />
                              ) : item.status === 'synced' ? (
                                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 text-emerald-600 shrink-0" />
                              ) : item.status === 'conflict' ? (
                                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 text-amber-600 shrink-0" />
                              ) : isErrorState ? (
                                <AlertCircle className="mt-0.5 h-3.5 w-3.5 text-rose-600 shrink-0" />
                              ) : (
                                <Clock className="mt-0.5 h-3.5 w-3.5 text-amber-600 shrink-0" />
                              )}
                              <div className="min-w-0 flex-1">
                                <span className="block truncate font-semibold text-slate-800">{item.label}</span>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.625rem] text-slate-500">
                                  <span>{SYNC_ENTITY_LABELS[item.entity] ?? item.entity}</span>
                                  <span>·</span>
                                  <span>{SYNC_ACTION_LABELS[item.action] ?? item.action}</span>
                                  {amountFcfa !== null && (
                                    <>
                                      <span>·</span>
                                      <span className="font-mono font-semibold text-slate-700 tabular-nums">
                                        {formatFcfa(amountFcfa)}
                                      </span>
                                    </>
                                  )}
                                  {item.retries > 0 && item.status !== 'synced' && (
                                    <>
                                      <span>·</span>
                                      <span className="font-mono tabular-nums">
                                        Essai {item.retries}/{maxRetries}
                                      </span>
                                    </>
                                  )}
                                  {item.followUp && (
                                    <>
                                      <span>·</span>
                                      <span className="text-sky-700 font-semibold">+1 modif. en attente</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <span className="font-mono text-[0.625rem] text-slate-500 tabular-nums">
                                {formatTime(item.createdAt)}
                              </span>
                              {(item.lastError || item.nextRetryAt) && (
                                <button
                                  type="button"
                                  onClick={() => setExpandedItemId(isExpanded ? null : item.id)}
                                  aria-label={isExpanded ? 'Masquer le détail' : 'Afficher le détail'}
                                  className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                >
                                  {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                </button>
                              )}
                            </div>
                          </div>

                          {item.lastError && isErrorState && (
                            <p
                              className={`mt-1.5 rounded-lg px-2 py-1 text-[0.625rem] leading-snug ${
                                item.status === 'conflict'
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-rose-50 text-rose-700'
                              } ${isExpanded ? 'whitespace-normal break-words' : 'truncate'}`}
                            >
                              {item.status === 'conflict'
                                ? 'Conflit : '
                                : item.status === 'failed'
                                  ? 'Échec définitif : '
                                  : 'Erreur : '}
                              {item.lastError}
                            </p>
                          )}

                          {isExpanded && item.nextRetryAt && item.status !== 'synced' && (
                            <p className="mt-1 text-[0.625rem] text-slate-500">
                              Prochaine tentative automatique : <strong className="text-slate-700">{formatTime(item.nextRetryAt)}</strong>
                            </p>
                          )}

                          {(isErrorState || item.status === 'retry') && (onRetryItem || onDiscardItem) && (
                            <div className="mt-2 flex items-center justify-end gap-1.5">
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
                            </div>
                          )}
                        </li>
                      );
                    })}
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
