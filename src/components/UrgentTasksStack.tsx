import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Clock,
  Droplets,
  Users,
  Shield,
  Wallet,
  Wrench,
  Sparkles,
  Package,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Zap,
  ArrowRight,
} from 'lucide-react';
import type { Bay, DailyTask, WashTicket } from '../types';
import { formatElapsedMinutes } from '../utils/format';
import { MOTION_EASE, MOTION_SPRING } from './MotionPrimitives';

interface Props {
  tasks: DailyTask[];
  bays: Bay[];
  tickets: WashTicket[];
  nowMs: number;
  onCompleteTask: (taskId: string) => void;
  onGoToBays: () => void;
  offsetForPowerUp?: boolean;
}

interface StackEntry {
  id: string;
  title: string;
  subtitle: string;
  icon: typeof Clock;
  accentBg: string;
  kind: 'task' | 'bay_overdue';
  taskId?: string;
}

const TASK_ICONS = {
  droplets: Droplets,
  clock: Clock,
  users: Users,
  shield: Shield,
  wallet: Wallet,
  wrench: Wrench,
  sparkles: Sparkles,
  package: Package,
};

export function UrgentTasksStack({
  tasks,
  bays,
  tickets,
  nowMs,
  onCompleteTask,
  onGoToBays,
  offsetForPowerUp = false,
}: Props) {
  const [expanded, setExpanded] = useState(false);

  // Gather both urgent pending DailyTasks AND live overdue wash bays
  const entries: StackEntry[] = [];

  for (const bay of bays) {
    if (!bay.startedAt || (bay.status !== 'occupied' && bay.status !== 'drying')) continue;
    const elapsed = formatElapsedMinutes(bay.startedAt, nowMs);
    if (elapsed > bay.estimatedMinutes) {
      const ticket = tickets.find((t) => t.id === bay.currentTicketId);
      entries.push({
        id: `overdue_${bay.id}`,
        title: `Retard Baie ${bay.number}`,
        subtitle: `${ticket ? `${ticket.plateNumber} · ` : ''}${elapsed} min / ${bay.estimatedMinutes} min`,
        icon: AlertTriangle,
        accentBg: 'bg-gradient-to-br from-amber-500 to-orange-600 text-white',
        kind: 'bay_overdue',
      });
    }
  }

  for (const t of tasks) {
    if (t.kind === 'urgent' && !t.completed) {
      entries.push({
        id: t.id,
        title: t.title,
        subtitle: t.description,
        icon: TASK_ICONS[t.icon] ?? Zap,
        accentBg: 'bg-gradient-to-br from-slate-900 to-sky-900 text-amber-300',
        kind: 'task',
        taskId: t.id,
      });
    }
  }

  if (entries.length === 0) return null;

  const previewStack = entries.slice(0, 3);

  return (
    <div
      className={`fixed right-3 sm:right-4 lg:right-5 z-40 flex flex-col items-end gap-2.5 no-print transition-[bottom] duration-200 ${
        offsetForPowerUp
          ? 'bottom-[calc(8.75rem+env(safe-area-inset-bottom,0px))] lg:bottom-[4.75rem]'
          : 'bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:bottom-5'
      }`}
    >
      {/* Vertically unfolded urgent task cards */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            key="stack-panel"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 14 }}
            transition={{ duration: 0.24, ease: MOTION_EASE }}
            className="flex flex-col items-end gap-2.5 w-[310px] sm:w-[340px] max-w-[calc(100vw-1.5rem)]"
          >
            {/* Header Label */}
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={MOTION_SPRING}
              className="surface-obsidian w-full rounded-2xl px-4 py-2.5 flex items-center justify-between text-white"
            >
              <div className="flex items-center gap-2">
                <Zap className="h-4 w-4 text-amber-300" />
                <span className="font-display text-xs font-bold tracking-wide">
                  Tâches urgentes ({entries.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                aria-label="Replier la pile"
                className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <ChevronDown className="h-4 w-4" />
              </button>
            </motion.div>

            {/* Vertical fanned list */}
            <div className="flex flex-col gap-2 w-full max-h-[52vh] overflow-y-auto pr-0.5">
              {entries.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <motion.div
                    key={item.id}
                    layout
                    initial={{ opacity: 0, y: 24, scale: 0.88 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 16, scale: 0.9 }}
                    transition={{
                      ...MOTION_SPRING,
                      delay: idx * 0.045,
                    }}
                    whileHover={{ y: -2, scale: 1.015 }}
                    className="surface-elevated-amber rounded-2xl p-3.5 flex items-start gap-3 w-full"
                  >
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-md ${item.accentBg}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900 leading-snug">{item.title}</p>
                      <p className="mt-0.5 text-[0.6875rem] text-slate-600 line-clamp-2">{item.subtitle}</p>
                      <div className="mt-2">
                        {item.kind === 'bay_overdue' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setExpanded(false);
                              onGoToBays();
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[0.6875rem] font-semibold text-white hover:bg-amber-700"
                          >
                            Voir la baie
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => item.taskId && onCompleteTask(item.taskId)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[0.6875rem] font-semibold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Valider
                          </button>
                        )}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Stacked Icon Deck Trigger */}
      <motion.button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        whileHover={{ scale: 1.06, y: -2 }}
        whileTap={{ scale: 0.94 }}
        transition={MOTION_SPRING}
        aria-expanded={expanded}
        aria-label={`Ouvrir les ${entries.length} tâches urgentes`}
        className="relative flex items-center gap-3 rounded-2xl surface-obsidian px-3.5 py-2.5 text-white cursor-pointer"
      >
        {/* Stacked overlapping icons deck */}
        <div className="relative h-10 w-12 shrink-0 flex items-center justify-center">
          {previewStack
            .slice()
            .reverse()
            .map((entry, idx) => {
              const Icon = entry.icon;
              const depth = previewStack.length - 1 - idx; // 0 = front icon
              return (
                <motion.div
                  key={entry.id}
                  animate={
                    expanded
                      ? { x: 0, y: 0, rotate: 0, scale: depth === 0 ? 1 : 0.7 }
                      : {
                          x: depth * -5,
                          y: depth * -3,
                          rotate: depth * -7,
                          scale: 1 - depth * 0.08,
                        }
                  }
                  transition={MOTION_SPRING}
                  style={{ zIndex: 10 - depth }}
                  className={`absolute flex h-9 w-9 items-center justify-center rounded-xl border border-white/25 shadow-lg ${entry.accentBg}`}
                >
                  <Icon className="h-4 w-4" />
                </motion.div>
              );
            })}
        </div>

        <div className="text-left pr-1">
          <div className="flex items-center gap-1.5">
            <span className="font-display text-xs font-extrabold tracking-tight">
              Urgences
            </span>
            <span className="font-mono text-xs font-extrabold text-amber-300 tabular-nums">
              {entries.length}
            </span>
          </div>
          <p className="text-[0.625rem] text-slate-300 whitespace-nowrap">
            {expanded ? 'Cliquer pour replier' : 'Cliquer pour déplier'}
          </p>
        </div>
      </motion.button>
    </div>
  );
}
