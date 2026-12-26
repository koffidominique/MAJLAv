import { lazy, Suspense, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CarFront,
  ChevronDown,
  Wallet,
  Clock,
  CheckCircle2,
  Droplets,
  Users,
  Shield,
  Wrench,
  Sparkles,
  Package,
  AlertTriangle,
  ArrowRight,
  Circle,
  Trash2,
} from 'lucide-react';
import type { Bay, DailyTask, Station, WashTicket, Washer } from '../types';
import {
  formatElapsedMinutes,
  formatFCFA,
  getTicketStatusLabel,
  getVehicleLabel,
} from '../utils/format';
import {
  ElevatedCard,
  MOTION_EASE,
  MOTION_SPRING,
  MotionProgressBar,
  StaggerGrid,
  StaggerItem,
} from './MotionPrimitives';
import { taskSchema } from '../lib/validation/schemas';
import { ticketNetAmount } from '../lib/p2';
import { fetchStationDashboardMetricsRpc, type StationDashboardMetrics } from '../lib/financialRpc';
import { EmptyState } from './QueryState';

const DailyWashChart = lazy(() => import('./DailyWashChart').then((module) => ({ default: module.DailyWashChart })));

interface Props {
  station: Station;
  bays: Bay[];
  tickets: WashTicket[];
  washers: Washer[];
  tasks: DailyTask[];
  nowMs: number;
  onToggleTask: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onAddTask: (title: string, kind: 'urgent' | 'routine') => void;
  onOpenNewTicket: () => void;
  onGoToBays: () => void;
  onGoToTickets: () => void;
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

export function DashboardView({
  station,
  bays,
  tickets,
  washers,
  tasks,
  nowMs,
  onToggleTask,
  onDeleteTask,
  onAddTask,
  onGoToBays,
  onGoToTickets,
}: Props) {
  const [taskFilter, setTaskFilter] = useState<'all' | 'urgent' | 'routine'>('all');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskKind, setNewTaskKind] = useState<'urgent' | 'routine'>('routine');
  const [burstTaskId, setBurstTaskId] = useState<string | null>(null);
  const [taskError, setTaskError] = useState('');
  const [serverMetrics, setServerMetrics] = useState<StationDashboardMetrics | null>(null);
  const [tasksExpanded, setTasksExpanded] = useState(() =>
    tasks.some((t) => t.kind === 'urgent' && !t.completed)
  );

  const todayStart = new Date(nowMs);
  todayStart.setHours(0, 0, 0, 0);
  const todayStartIso = todayStart.toISOString();
  const todayKey = todayStart.toDateString();
  const isToday = (iso?: string) => (iso ? new Date(iso).toDateString() === todayKey : false);

  useEffect(() => {
    let cancelled = false;
    const endIso = new Date(Date.parse(todayStartIso) + 86_400_000 - 1).toISOString();
    void fetchStationDashboardMetricsRpc({
      stationId: station.id,
      fromIso: todayStartIso,
      toIso: endIso,
    }).then((result) => {
      if (cancelled) return;
      if (result.ok && result.data) {
        setServerMetrics(result.data);
      } else {
        setServerMetrics(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [station.id, todayStartIso, tickets.length]);

  const localRevenueToday = tickets
    .filter((t) => t.paid && t.status !== 'cancelled' && isToday(t.completedAt ?? t.createdAt))
    .reduce((sum, t) => sum + ticketNetAmount(t), 0);
  const revenueToday = serverMetrics ? Math.max(0, serverMetrics.net_revenue - serverMetrics.refunds_total) : localRevenueToday;
  const completedCount = tickets.filter(
    (t) => t.status === 'completed' && isToday(t.completedAt ?? t.createdAt)
  ).length;
  const activeTickets = tickets.filter((t) => t.status === 'washing' || t.status === 'drying').length;
  const waitingTickets = tickets.filter((t) => t.status === 'waiting').length;
  const occupiedBays = bays.filter((b) => b.status === 'occupied' || b.status === 'drying').length;
  const availableWashers = washers.filter((w) => w.status === 'disponible').length;

  const urgentOverdueBays = bays.filter((b) => {
    if (!b.startedAt || (b.status !== 'occupied' && b.status !== 'drying')) return false;
    return formatElapsedMinutes(b.startedAt, nowMs) > b.estimatedMinutes;
  });

  const completedTasks = tasks.filter((t) => t.completed).length;
  const taskProgress = tasks.length === 0 ? 0 : Math.round((completedTasks / tasks.length) * 100);
  const urgentPendingCount = tasks.filter((t) => t.kind === 'urgent' && !t.completed).length;

  const filteredTasks = tasks
    .filter((t) => (taskFilter === 'all' ? true : t.kind === taskFilter))
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      if (a.kind !== b.kind) return a.kind === 'urgent' ? -1 : 1;
      return 0;
    });

  const handleCheckTask = (task: DailyTask) => {
    if (!task.completed) {
      setBurstTaskId(task.id);
      setTimeout(() => setBurstTaskId((curr) => (curr === task.id ? null : curr)), 950);
    }
    onToggleTask(task.id);
  };

  const handleCreateTask = () => {
    setTaskError('');
    const validation = taskSchema.safeParse({ title: newTaskTitle, kind: newTaskKind });
    if (!validation.success) {
      setTaskError(validation.error.issues[0]?.message ?? 'Tâche invalide.');
      return;
    }
    onAddTask(validation.data.title, validation.data.kind);
    setNewTaskTitle('');
  };

  const recentTickets = [...tickets]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 5);

  return (
    <div className="space-y-6">
      {taskError && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{taskError}</p>}
      {/* Header Welcome Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {station.commune}, {station.city} · {station.openingHours}
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            {station.name}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <motion.button
            type="button"
            whileHover={{ scale: 1.03, y: -2 }}
            whileTap={{ scale: 0.96 }}
            transition={MOTION_SPRING}
            onClick={onGoToBays}
            className="btn-soft-elevated inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-800 whitespace-nowrap shrink-0"
          >
            <CarFront className="h-4 w-4 text-sky-700" />
            Gérer les baies
          </motion.button>
        </div>
      </div>

      {/* Elevated KPI Strip */}
      <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <StaggerItem>
          <ElevatedCard className="rounded-2xl p-5 h-full">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Recette encaissée</span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-100/90 text-sky-700">
                <Wallet className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 font-display text-2xl font-extrabold text-slate-900 tabular-nums">
              {formatFCFA(revenueToday)}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {completedCount} véhicule{completedCount > 1 ? 's' : ''} livré{completedCount > 1 ? 's' : ''}
            </p>
          </ElevatedCard>
        </StaggerItem>

        <StaggerItem>
          <ElevatedCard
            variant={urgentOverdueBays.length > 0 ? 'amber' : 'default'}
            className="rounded-2xl p-5 h-full"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Baies actives</span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100/90 text-emerald-700">
                <CarFront className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 font-display text-2xl font-extrabold text-slate-900 tabular-nums">
              {occupiedBays} / {bays.length}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {urgentOverdueBays.length > 0 ? (
                <span className="font-semibold text-amber-700">
                  {urgentOverdueBays.length} en dépassement de temps
                </span>
              ) : (
                `${activeTickets} véhicule(s) en cours`
              )}
            </p>
          </ElevatedCard>
        </StaggerItem>

        <StaggerItem>
          <ElevatedCard className="rounded-2xl p-5 h-full">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">File d’attente</span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100/90 text-amber-700">
                <Clock className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 font-display text-2xl font-extrabold text-slate-900 tabular-nums">
              {waitingTickets}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {availableWashers} laveur{availableWashers > 1 ? 's' : ''} disponible{availableWashers > 1 ? 's' : ''}
            </p>
          </ElevatedCard>
        </StaggerItem>

        <StaggerItem>
          <ElevatedCard variant="sky" className="rounded-2xl p-5 h-full">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Progression tâches</span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-100/90 text-sky-700">
                <CheckCircle2 className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 font-display text-2xl font-extrabold text-slate-900 tabular-nums">
              {taskProgress}%
            </p>
            <div className="mt-2.5">
              <MotionProgressBar percent={taskProgress} />
            </div>
          </ElevatedCard>
        </StaggerItem>
      </StaggerGrid>

      {/* Interactive Recharts Daily Washes Evolution */}
      <Suspense fallback={<div role="status" className="h-[270px] animate-pulse rounded-2xl bg-slate-100" />}>
        <DailyWashChart tickets={tickets} />
      </Suspense>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Urgent & Routine Tasks (collapsible) */}
        <section className="lg:col-span-7 surface-elevated rounded-2xl overflow-hidden">
          <div className={`p-5 ${tasksExpanded ? 'border-b border-slate-200/70' : ''}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                aria-expanded={tasksExpanded}
                onClick={() => setTasksExpanded((prev) => !prev)}
                className="flex flex-1 min-w-0 items-center justify-between gap-3 text-left"
              >
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-extrabold text-slate-900">
                    Tâches du jour
                  </h2>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {completedTasks} / {tasks.length} accomplies
                    {urgentPendingCount > 0 ? ` · ${urgentPendingCount} urgente(s) à traiter` : ' · Aucune urgence'}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600">
                  {tasksExpanded ? 'Masquer' : 'Afficher'}
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${tasksExpanded ? 'rotate-180' : ''}`} />
                </span>
              </button>
            </div>
            {tasksExpanded && (
              <>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1">
                {(['all', 'urgent', 'routine'] as const).map((tab) => {
                  const active = taskFilter === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setTaskFilter(tab)}
                      className={`relative z-10 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        active ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="task-filter-pill"
                          transition={MOTION_SPRING}
                          className="absolute inset-0 -z-10 rounded-lg bg-white shadow-sm border border-slate-200/80"
                        />
                      )}
                      {tab === 'all' ? 'Toutes' : tab === 'urgent' ? 'Urgentes' : 'Habituelles'}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-4 flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateTask();
                }}
                placeholder="Ajouter une tâche rapide (ex. Vérifier la cuve d’eau)..."
                className="flex-1 min-w-0 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-sky-600 focus:ring-4 focus:ring-sky-500/15"
              />
              <div className="flex gap-2">
                <select
                  value={newTaskKind}
                  onChange={(e) => setNewTaskKind(e.target.value as 'urgent' | 'routine')}
                  className="flex-1 sm:flex-none rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-sky-600"
                >
                  <option value="routine">Habituelle</option>
                  <option value="urgent">Urgente</option>
                </select>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.95 }}
                  transition={MOTION_SPRING}
                  onClick={handleCreateTask}
                  className="btn-dark-elevated rounded-xl px-4 py-2.5 text-xs font-semibold text-white whitespace-nowrap"
                >
                  Ajouter
                </motion.button>
              </div>
            </div>
              </>
            )}
          </div>

          {tasksExpanded && (
          <div className="divide-y divide-slate-100">
            <AnimatePresence initial={false}>
              {filteredTasks.length === 0 ? (
                <EmptyState title="Aucune tâche" message="Aucune tâche dans cette catégorie." />
              ) : (
                filteredTasks.map((task) => {
                  const Icon = TASK_ICONS[task.icon] ?? Sparkles;
                  const isUrgentOpen = task.kind === 'urgent' && !task.completed;
                  const isBursting = burstTaskId === task.id;
                  return (
                    <motion.div
                      layout
                      key={task.id}
                      role="button"
                      tabIndex={0}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      transition={{ duration: 0.28, ease: MOTION_EASE }}
                      whileHover={{ x: 4, backgroundColor: 'rgba(240, 249, 255, 0.7)' }}
                      whileTap={{ scale: 0.99 }}
                      onClick={() => handleCheckTask(task)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') handleCheckTask(task);
                      }}
                      className={`relative w-full flex items-start gap-3.5 px-5 py-4 text-left ${
                        task.completed ? 'bg-slate-50/70' : ''
                      }`}
                    >
                      {isBursting && (
                        <span className="pointer-events-none absolute left-11 top-1 z-20 inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[0.6875rem] font-bold text-white shadow-lg animate-float-burst">
                          <Sparkles className="h-3 w-3" /> Validé !
                        </span>
                      )}
                      <motion.div
                        animate={task.completed ? { scale: [1, 1.18, 1] } : { scale: 1 }}
                        transition={{ duration: 0.32 }}
                        className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                          task.completed
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : isUrgentOpen
                              ? 'bg-amber-100 border-amber-300 text-amber-700 animate-urgent-breath'
                              : 'bg-sky-50 border-sky-200 text-sky-700'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </motion.div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-sm font-semibold ${
                              task.completed ? 'line-through text-slate-400' : 'text-slate-900'
                            }`}
                          >
                            {task.title}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span
                            className={`text-xs font-semibold ${
                              task.completed
                                ? 'text-emerald-700'
                                : isUrgentOpen
                                  ? 'text-amber-700'
                                  : 'text-slate-500'
                            }`}
                          >
                            {task.completed
                              ? 'Terminée'
                              : task.kind === 'urgent'
                                ? 'Urgente'
                                : 'Habituelle'}
                          </span>
                        </div>
                        <p className={`mt-0.5 text-xs ${task.completed ? 'text-slate-400' : 'text-slate-500'}`}>
                          {task.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label="Supprimer la tâche"
                        onClick={(event) => {
                          event.stopPropagation();
                          onDeleteTask(task.id);
                        }}
                        className="mt-1 shrink-0 rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                      <div className="mt-1 shrink-0">
                        {task.completed ? (
                          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                        ) : (
                          <Circle className="h-5 w-5 text-slate-300" />
                        )}
                      </div>
                    </motion.div>
                  );
                })
              )}
            </AnimatePresence>
          </div>
          )}
        </section>

        {/* Right Column */}
        <div className="lg:col-span-5 space-y-6">
          <section className="surface-elevated rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-base font-extrabold text-slate-900">État des baies</h2>
              <button
                type="button"
                onClick={onGoToBays}
                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:text-sky-800 whitespace-nowrap"
              >
                Tout voir
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {bays.map((bay) => {
                const ticket = tickets.find((t) => t.id === bay.currentTicketId);
                const elapsed = bay.startedAt ? formatElapsedMinutes(bay.startedAt, nowMs) : 0;
                const overdue =
                  (bay.status === 'occupied' || bay.status === 'drying') &&
                  elapsed > bay.estimatedMinutes;
                return (
                  <motion.button
                    key={bay.id}
                    type="button"
                    whileHover={{ y: -4, scale: 1.025 }}
                    whileTap={{ scale: 0.97 }}
                    transition={MOTION_SPRING}
                    onClick={onGoToBays}
                    className={`rounded-2xl p-4 text-left ${
                      overdue
                        ? 'surface-elevated-amber'
                        : bay.status === 'available' || bay.status === 'maintenance'
                          ? 'surface-elevated surface-elevated-interactive'
                          : 'surface-elevated-sky surface-elevated-interactive'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-900">Baie {bay.number}</span>
                      <span
                        className={`text-xs font-semibold ${
                          overdue
                            ? 'text-amber-700'
                            : bay.status === 'available'
                              ? 'text-emerald-700'
                              : bay.status === 'maintenance'
                                ? 'text-slate-500'
                                : 'text-sky-700'
                        }`}
                      >
                        {overdue
                          ? 'Retard'
                          : bay.status === 'available'
                            ? 'Libre'
                            : bay.status === 'occupied'
                              ? 'Lavage'
                              : bay.status === 'drying'
                                ? 'Finition'
                                : 'Maintenance'}
                      </span>
                    </div>
                    {ticket ? (
                      <div className="mt-2">
                        <p className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                          {ticket.plateNumber}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums flex items-center gap-1 mt-0.5">
                          {overdue && <AlertTriangle className="h-3 w-3 text-amber-600" />}
                          {elapsed} / {bay.estimatedMinutes} min
                        </p>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-slate-500">
                        {bay.status === 'maintenance' ? 'Indisponible' : 'Prête à recevoir un véhicule'}
                      </p>
                    )}
                  </motion.button>
                );
              })}
            </div>
          </section>

          <section className="surface-elevated rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/70">
              <h2 className="font-display text-base font-extrabold text-slate-900">Derniers tickets</h2>
              <button
                type="button"
                onClick={onGoToTickets}
                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:text-sky-800 whitespace-nowrap"
              >
                File complète
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {recentTickets.length === 0 ? (
                <EmptyState title="Aucun ticket aujourd’hui" message="Les nouveaux tickets de la station apparaîtront ici." />
              ) : (
                recentTickets.map((t) => (
                  <motion.div
                    key={t.id}
                    whileHover={{ x: 4, backgroundColor: 'rgba(248, 250, 252, 0.9)' }}
                    transition={{ duration: 0.18 }}
                    className="flex items-center justify-between gap-3 px-5 py-3.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <span className="font-mono text-xs font-bold text-sky-700 tabular-nums">{t.ticketNumber}</span>
                        <span className="truncate">{t.plateNumber}</span>
                      </div>
                      <p className="text-xs text-slate-500 truncate">
                        {getVehicleLabel(t.vehicleType, station.pricing?.vehicleCategories)} · {getTicketStatusLabel(t.status)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                        {formatFCFA(ticketNetAmount(t))}
                      </p>
                      <p className={`text-[0.6875rem] font-semibold ${t.paid ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {t.paid ? 'Payé' : 'À encaisser'}
                      </p>
                    </div>
                  </motion.div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
