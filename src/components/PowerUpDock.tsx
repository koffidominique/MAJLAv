import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Award,
  CarFront,
  EyeOff,
  PlusCircle,
  ReceiptText,
  RefreshCw,
  ScanLine,
  Tag,
  Users,
  WalletCards,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import type { PlanDefinition, UserAccount } from '../types';
import type { OwnerTab } from '../router';
import { hasPermissionForTab, resolvePermissions } from '../lib/permissions';
import { MOTION_EASE, MOTION_SPRING } from './MotionPrimitives';

const STORAGE_KEY_PREFIX = 'lavepro_powerup_prefs_v1';

export interface PowerUpPrefs {
  /** Whether the floating PowerUp dock is shown in the workspace. */
  visible: boolean;
  /** Whether the action icon grid is currently expanded. */
  expanded: boolean;
}

export const DEFAULT_POWERUP_PREFS: PowerUpPrefs = {
  visible: true,
  expanded: false,
};

function getStorageKey(userId?: string | null): string {
  return userId ? `${STORAGE_KEY_PREFIX}:${userId}` : STORAGE_KEY_PREFIX;
}

export function loadPowerUpPrefs(userId?: string | null): PowerUpPrefs {
  if (typeof window === 'undefined') return DEFAULT_POWERUP_PREFS;
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return DEFAULT_POWERUP_PREFS;
    const parsed = JSON.parse(raw) as Partial<PowerUpPrefs>;
    return {
      visible: typeof parsed.visible === 'boolean' ? parsed.visible : DEFAULT_POWERUP_PREFS.visible,
      expanded: typeof parsed.expanded === 'boolean' ? parsed.expanded : DEFAULT_POWERUP_PREFS.expanded,
    };
  } catch {
    return DEFAULT_POWERUP_PREFS;
  }
}

export function savePowerUpPrefs(userId: string | null | undefined, prefs: PowerUpPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getStorageKey(userId), JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / privacy errors in embedded browsers.
  }
}

export type PowerUpActionId =
  | 'new_ticket'
  | 'scan'
  | 'bays'
  | 'tickets'
  | 'cash'
  | 'pricing'
  | 'loyalty'
  | 'team'
  | 'sync';

export interface PowerUpActionDef {
  id: PowerUpActionId;
  label: string;
  shortLabel: string;
  tab?: OwnerTab;
  kind: 'primary' | 'nav' | 'utility';
}

const ALL_POWERUP_ACTIONS: PowerUpActionDef[] = [
  { id: 'new_ticket', label: 'Nouveau ticket', shortLabel: 'Ticket', kind: 'primary' },
  { id: 'scan', label: 'Scanner plaque / QR', shortLabel: 'Scanner', kind: 'utility' },
  { id: 'bays', label: 'Baies en direct', shortLabel: 'Baies', tab: 'bays', kind: 'nav' },
  { id: 'tickets', label: 'Tickets & encaissement', shortLabel: 'Tickets', tab: 'tickets', kind: 'nav' },
  { id: 'cash', label: 'Caisse journalière', shortLabel: 'Caisse', tab: 'cash', kind: 'nav' },
  { id: 'pricing', label: 'Services & tarifs', shortLabel: 'Tarifs', tab: 'pricing', kind: 'nav' },
  { id: 'loyalty', label: 'Clients & fidélité', shortLabel: 'Fidélité', tab: 'loyalty', kind: 'nav' },
  { id: 'team', label: 'Équipe & gérant', shortLabel: 'Équipe', tab: 'team', kind: 'nav' },
  { id: 'sync', label: 'Synchronisation locale', shortLabel: 'Synchro', kind: 'utility' },
];

export function getPowerUpActions(user: UserAccount, plan: PlanDefinition): PowerUpActionDef[] {
  const perms = resolvePermissions(user, plan);
  return ALL_POWERUP_ACTIONS.filter((action) => {
    if (action.id === 'cash') return perms.canAccessCash;
    if (action.id === 'pricing') return perms.canManagePricing;
    if (action.id === 'team') return perms.canManageTeam;
    if (!action.tab) return true;
    return hasPermissionForTab(user, plan, action.tab);
  });
}

function getActionIcon(id: PowerUpActionId, isOnline: boolean) {
  switch (id) {
    case 'new_ticket':
      return PlusCircle;
    case 'scan':
      return ScanLine;
    case 'bays':
      return CarFront;
    case 'tickets':
      return ReceiptText;
    case 'cash':
      return WalletCards;
    case 'pricing':
      return Tag;
    case 'loyalty':
      return Award;
    case 'team':
      return Users;
    case 'sync':
      return isOnline ? RefreshCw : WifiOff;
  }
}

export interface PowerUpDockProps {
  visible: boolean;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onHide: () => void;
  currentUser: UserAccount;
  plan: PlanDefinition;
  activeTab: OwnerTab;
  accentGradientFrom: string;
  accentGradientTo: string;
  isOnline: boolean;
  pendingSyncCount: number;
  syncing: boolean;
  onNewTicket: () => void;
  onOpenScanner: () => void;
  onSelectTab: (tab: OwnerTab) => void;
  onOpenSync: () => void;
}

export function PowerUpDock({
  visible,
  expanded,
  onExpandedChange,
  onHide,
  currentUser,
  plan,
  activeTab,
  accentGradientFrom,
  accentGradientTo,
  isOnline,
  pendingSyncCount,
  syncing,
  onNewTicket,
  onOpenScanner,
  onSelectTab,
  onOpenSync,
}: PowerUpDockProps) {
  const [hoveredId, setHoveredId] = useState<PowerUpActionId | null>(null);

  const actions = useMemo(() => getPowerUpActions(currentUser, plan), [currentUser, plan]);

  useEffect(() => {
    if (!visible) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable;
      if (event.key === 'Escape' && expanded) {
        onExpandedChange(false);
        return;
      }
      if (!isTyping && event.altKey && event.key.toLowerCase() === 'p') {
        event.preventDefault();
        onExpandedChange(!expanded);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, expanded, onExpandedChange]);

  const runAction = (action: PowerUpActionDef) => {
    switch (action.id) {
      case 'new_ticket':
        onNewTicket();
        break;
      case 'scan':
        onOpenScanner();
        break;
      case 'sync':
        onOpenSync();
        break;
      default:
        if (action.tab) onSelectTab(action.tab);
        break;
    }
    onExpandedChange(false);
  };

  return (
    <AnimatePresence>
      {visible && (
        <>
          {/* Soft tap-outside scrim on mobile/desktop when expanded */}
          <AnimatePresence>
            {expanded && (
              <motion.div
                key="powerup-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: MOTION_EASE }}
                onClick={() => onExpandedChange(false)}
                aria-hidden="true"
                className="fixed inset-0 z-40 bg-slate-950/25 backdrop-blur-[1px] sm:bg-slate-950/10 no-print"
              />
            )}
          </AnimatePresence>

          {/* Bottom-right mobile-first floating dock */}
          <motion.div
            key="powerup-dock"
            initial={{ opacity: 0, y: 24, scale: 0.85 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.85 }}
            transition={MOTION_SPRING}
            className="fixed right-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] sm:right-4 lg:right-5 lg:bottom-5 z-50 flex flex-col items-end gap-2.5 no-print pointer-events-none"
          >
            {/* Mobile-first 3-column quick action popover anchored bottom-right */}
            <AnimatePresence>
              {expanded && (
                <motion.nav
                  key="powerup-panel"
                  role="toolbar"
                  aria-label="Actions rapides PowerUp"
                  initial={{ opacity: 0, y: 18, scale: 0.9, transformOrigin: 'bottom right' }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 14, scale: 0.92 }}
                  transition={MOTION_SPRING}
                  className="pointer-events-auto w-[min(304px,calc(100vw-1.5rem))] sm:w-[320px] origin-bottom-right rounded-3xl border border-white/15 bg-slate-950/94 p-3 text-white shadow-2xl shadow-slate-950/45 backdrop-blur-xl"
                >
                  <div className="flex items-center justify-between gap-2 px-1 pb-2.5 mb-2 border-b border-white/10">
                    <div className="flex items-center gap-2">
                      <span
                        className="flex h-6 w-6 items-center justify-center rounded-lg text-white"
                        style={{ background: `linear-gradient(135deg, ${accentGradientFrom}, ${accentGradientTo})` }}
                      >
                        <Zap className="h-3.5 w-3.5 fill-current" />
                      </span>
                      <span className="font-display text-xs font-extrabold tracking-wide text-white">
                        PowerUp
                      </span>
                      <span className="hidden sm:inline text-[0.625rem] font-medium text-slate-400">
                        Alt+P
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={onHide}
                      aria-label="Masquer PowerUp"
                      title="Masquer PowerUp (réactivable dans l’en-tête)"
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[0.625rem] font-bold text-slate-300 hover:bg-rose-500/20 hover:text-rose-200 transition-colors"
                    >
                      <EyeOff className="h-3.5 w-3.5" />
                      <span>Masquer</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {actions.map((action, index) => {
                      const Icon = getActionIcon(action.id, isOnline);
                      const isActive = Boolean(action.tab && action.tab === activeTab);
                      const isPrimary = action.kind === 'primary';
                      const showSyncBadge = action.id === 'sync' && (pendingSyncCount > 0 || !isOnline);

                      return (
                        <motion.button
                          key={action.id}
                          type="button"
                          initial={{ opacity: 0, scale: 0.72, y: 10 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.78, y: 6 }}
                          transition={{ ...MOTION_SPRING, delay: index * 0.025 }}
                          whileHover={{ y: -2, scale: 1.04 }}
                          whileTap={{ scale: 0.92 }}
                          onMouseEnter={() => setHoveredId(action.id)}
                          onMouseLeave={() => setHoveredId((prev) => (prev === action.id ? null : prev))}
                          onFocus={() => setHoveredId(action.id)}
                          onBlur={() => setHoveredId((prev) => (prev === action.id ? null : prev))}
                          onClick={() => runAction(action)}
                          aria-label={action.label}
                          title={action.label}
                          className={`relative flex min-h-[68px] flex-col items-center justify-center gap-1.5 rounded-2xl px-1.5 py-2.5 text-center transition-colors ${
                            isPrimary
                              ? 'text-white shadow-lg'
                              : isActive
                                ? 'bg-white text-slate-950 shadow-md'
                                : 'bg-white/10 text-slate-100 active:bg-white/25 hover:bg-white/20'
                          }`}
                          style={
                            isPrimary
                              ? { background: `linear-gradient(135deg, ${accentGradientFrom}, ${accentGradientTo})` }
                              : undefined
                          }
                        >
                          <Icon
                            className={`h-5 w-5 shrink-0 ${
                              action.id === 'sync' && syncing ? 'animate-spin' : ''
                            } ${action.id === 'sync' && !isOnline ? 'text-amber-300' : ''}`}
                          />
                          <span className="text-[0.6875rem] font-bold leading-tight truncate max-w-full">
                            {action.shortLabel}
                          </span>
                          {showSyncBadge && (
                            <span
                              className={`absolute top-1.5 right-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[0.5625rem] font-extrabold tabular-nums text-white shadow ${
                                !isOnline ? 'bg-amber-500' : 'bg-sky-500'
                              }`}
                            >
                              {pendingSyncCount > 0 ? (pendingSyncCount > 99 ? '99+' : pendingSyncCount) : '!'}
                            </span>
                          )}
                        </motion.button>
                      );
                    })}
                  </div>

                  {/* Subtle description footer updated on hover/focus (desktop) */}
                  <p className="hidden sm:block mt-2.5 px-1 text-center text-[0.625rem] text-slate-400 truncate min-h-[14px]">
                    {hoveredId
                      ? actions.find((a) => a.id === hoveredId)?.label
                      : 'Appuyez sur une icône pour lancer une tâche rapide'}
                  </p>
                </motion.nav>
              )}
            </AnimatePresence>

            {/* Mobile-first trigger: compact thumb FAB on mobile, labeled pill on sm+ */}
            <motion.button
              type="button"
              layout
              whileHover={{ scale: 1.06, y: -2 }}
              whileTap={{ scale: 0.92 }}
              transition={MOTION_SPRING}
              onClick={() => onExpandedChange(!expanded)}
              aria-expanded={expanded}
              aria-label={expanded ? 'Réduire PowerUp' : 'Ouvrir PowerUp (Alt+P)'}
              title={expanded ? 'Réduire PowerUp (Échap)' : 'PowerUp — actions rapides (Alt+P)'}
              className="pointer-events-auto relative inline-flex h-12 w-12 sm:w-auto items-center justify-center gap-2 rounded-2xl border border-white/15 bg-slate-950/94 sm:px-3.5 text-white shadow-xl shadow-slate-950/40 backdrop-blur-xl"
            >
              <span
                className="flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-xl text-white shadow-inner"
                style={{ background: `linear-gradient(135deg, ${accentGradientFrom}, ${accentGradientTo})` }}
              >
                <motion.span
                  key={expanded ? 'close' : 'open'}
                  initial={{ rotate: -90, scale: 0.6, opacity: 0 }}
                  animate={{ rotate: 0, scale: 1, opacity: 1 }}
                  transition={{ duration: 0.2, ease: MOTION_EASE }}
                  className="inline-flex"
                >
                  {expanded ? <X className="h-4 w-4" /> : <Zap className="h-4 w-4 fill-current" />}
                </motion.span>
              </span>
              <span className="hidden sm:inline font-display text-xs font-extrabold tracking-wide pr-0.5">
                PowerUp
              </span>
              {!expanded && (pendingSyncCount > 0 || !isOnline) && (
                <span
                  className={`absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[0.5625rem] font-extrabold tabular-nums text-white shadow ${
                    !isOnline ? 'bg-amber-500' : 'bg-sky-500'
                  }`}
                >
                  {pendingSyncCount > 0 ? (pendingSyncCount > 99 ? '99+' : pendingSyncCount) : '!'}
                </span>
              )}
            </motion.button>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
