import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { TrendingUp, BarChart3, Activity } from 'lucide-react';
import type { WashTicket } from '../types';
import { formatFCFA } from '../utils/format';
import { ticketNetAmount } from '../lib/p2';
import { useAppSelector } from '../store/app';
import { MOTION_EASE, MOTION_SPRING } from './MotionPrimitives';

interface Props {
  tickets: WashTicket[];
}

interface DayPoint {
  dateKey: string;
  label: string;
  fullDate: string;
  vehicules: number;
  recette: number;
  termines: number;
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function DailyWashChart({ tickets }: Props) {
  const isDark = useAppSelector((state) => state.ui.theme === 'dark');
  const tickColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark ? 'rgba(148,163,184,0.16)' : 'rgba(148,163,184,0.28)';
  const [rangeDays, setRangeDays] = useState<7 | 14>(7);
  const [chartType, setChartType] = useState<'area' | 'bar'>('area');

  const data = useMemo<DayPoint[]>(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const map = new Map<string, { vehicules: number; recette: number; termines: number }>();

    for (const t of tickets) {
      if (t.status === 'cancelled') continue;
      const dt = new Date(t.completedAt ?? t.createdAt);
      const key = toLocalDateKey(dt);
      const existing = map.get(key) ?? { vehicules: 0, recette: 0, termines: 0 };
      existing.vehicules += 1;
      if (t.status === 'completed') existing.termines += 1;
      if (t.paid) existing.recette += ticketNetAmount(t);
      map.set(key, existing);
    }

    const points: DayPoint[] = [];
    for (let i = rangeDays - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = toLocalDateKey(d);
      const entry = map.get(key) ?? { vehicules: 0, recette: 0, termines: 0 };
      const label = d.toLocaleDateString('fr-FR', {
        weekday: rangeDays === 7 ? 'short' : undefined,
        day: '2-digit',
        month: rangeDays === 14 ? '2-digit' : undefined,
      });
      const fullDate = d.toLocaleDateString('fr-FR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      });
      points.push({
        dateKey: key,
        label: label.replace('.', ''),
        fullDate: fullDate.charAt(0).toUpperCase() + fullDate.slice(1),
        vehicules: entry.vehicules,
        recette: entry.recette,
        termines: entry.termines,
      });
    }
    return points;
  }, [tickets, rangeDays]);

  const totalVehicles = data.reduce((s, d) => s + d.vehicules, 0);
  const avgPerDay = data.length > 0 ? (totalVehicles / data.length).toFixed(1) : '0';
  const peakDay = data.reduce<DayPoint | null>(
    (best, d) => (!best || d.vehicules > best.vehicules ? d : best),
    null
  );
  const totalRevenue = data.reduce((s, d) => s + d.recette, 0);

  return (
    <motion.section
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.42, ease: MOTION_EASE }}
      className="surface-elevated rounded-2xl p-5 sm:p-6"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-700 mb-1">
            <TrendingUp className="h-4 w-4" />
            <span>Évolution de l’activité</span>
          </div>
          <h2 className="font-display text-lg font-extrabold text-slate-900">
            Véhicules lavés par jour
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
            Total : <span className="font-semibold text-slate-800">{totalVehicles} véhicules</span>
            {' · '}
            Moyenne : <span className="font-semibold text-slate-800">{avgPerDay} / jour</span>
            {peakDay && peakDay.vehicules > 0 && (
              <>
                {' · '}
                Pic : <span className="font-semibold text-sky-700">{peakDay.vehicules}</span> ({peakDay.label})
              </>
            )}
            {' · '}
            Recette période : <span className="font-mono font-semibold text-slate-800">{formatFCFA(totalRevenue)}</span>
          </p>
        </div>

        {/* Interactive Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Range Toggle */}
          <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1">
            {([7, 14] as const).map((days) => {
              const active = rangeDays === days;
              return (
                <button
                  key={days}
                  type="button"
                  onClick={() => setRangeDays(days)}
                  className={`relative z-10 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="chart-range-pill"
                      transition={MOTION_SPRING}
                      className="absolute inset-0 -z-10 rounded-lg bg-white shadow-sm border border-slate-200/80"
                    />
                  )}
                  {days} jours
                </button>
              );
            })}
          </div>

          {/* Chart Type Toggle */}
          <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1">
            {(
              [
                { id: 'area', label: 'Courbe', icon: Activity },
                { id: 'bar', label: 'Barres', icon: BarChart3 },
              ] as const
            ).map((mode) => {
              const active = chartType === mode.id;
              const Icon = mode.icon;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setChartType(mode.id)}
                  title={mode.label}
                  className={`relative z-10 inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="chart-type-pill"
                      transition={MOTION_SPRING}
                      className="absolute inset-0 -z-10 rounded-lg bg-white shadow-sm border border-slate-200/80"
                    />
                  )}
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{mode.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Chart Canvas */}
      <div className="h-[270px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          {chartType === 'area' ? (
            <AreaChart data={data} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id="washAreaFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0284c7" stopOpacity={0.32} />
                  <stop offset="95%" stopColor="#0284c7" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: '0.75rem', fill: tickColor }}
                axisLine={{ stroke: gridColor }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: '0.75rem', fill: tickColor }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                  cursor={{ stroke: '#0284c7', strokeWidth: 1.5, strokeDasharray: '4 4' }}
                content={({ active, payload }) => {
                  if (!active || !payload || !payload.length) return null;
                  const pt = payload[0]!.payload as DayPoint;
                  return (
                    <div className="surface-obsidian rounded-xl px-4 py-3 text-white min-w-[180px]">
                      <p className="text-xs font-medium text-sky-300">{pt.fullDate}</p>
                      <div className="mt-1.5 flex items-baseline justify-between gap-4">
                        <span className="text-xs text-slate-300">Véhicules</span>
                        <span className="font-display text-lg font-extrabold tabular-nums">
                          {pt.vehicules}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between gap-4 text-xs">
                        <span className="text-slate-400">Terminés</span>
                        <span className="font-mono font-semibold tabular-nums text-emerald-300">
                          {pt.termines}
                        </span>
                      </div>
                      <div className="mt-1.5 pt-1.5 border-t border-white/10 flex items-baseline justify-between gap-4 text-xs">
                        <span className="text-slate-400">Encaissé</span>
                        <span className="font-mono font-bold tabular-nums text-amber-300">
                          {formatFCFA(pt.recette)}
                        </span>
                      </div>
                    </div>
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="vehicules"
                name="Véhicules lavés"
                stroke="#0284c7"
                strokeWidth={3}
                fillOpacity={1}
                fill="url(#washAreaFill)"
                activeDot={{ r: 6, fill: '#0284c7', stroke: '#ffffff', strokeWidth: 2 }}
                animationDuration={550}
              />
            </AreaChart>
          ) : (
            <BarChart data={data} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id="washBarFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0284c7" stopOpacity={1} />
                  <stop offset="100%" stopColor="#0369a1" stopOpacity={0.85} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: '0.75rem', fill: tickColor }}
                axisLine={{ stroke: gridColor }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: '0.75rem', fill: tickColor }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(2, 132, 199, 0.08)' }}
                content={({ active, payload }) => {
                  if (!active || !payload || !payload.length) return null;
                  const pt = payload[0]!.payload as DayPoint;
                  return (
                    <div className="surface-obsidian rounded-xl px-4 py-3 text-white min-w-[180px]">
                      <p className="text-xs font-medium text-sky-300">{pt.fullDate}</p>
                      <div className="mt-1.5 flex items-baseline justify-between gap-4">
                        <span className="text-xs text-slate-300">Véhicules</span>
                        <span className="font-display text-lg font-extrabold tabular-nums">
                          {pt.vehicules}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between gap-4 text-xs">
                        <span className="text-slate-400">Terminés</span>
                        <span className="font-mono font-semibold tabular-nums text-emerald-300">
                          {pt.termines}
                        </span>
                      </div>
                      <div className="mt-1.5 pt-1.5 border-t border-white/10 flex items-baseline justify-between gap-4 text-xs">
                        <span className="text-slate-400">Encaissé</span>
                        <span className="font-mono font-bold tabular-nums text-amber-300">
                          {formatFCFA(pt.recette)}
                        </span>
                      </div>
                    </div>
                  );
                }}
              />
              <Bar
                dataKey="vehicules"
                name="Véhicules lavés"
                fill="url(#washBarFill)"
                radius={[8, 8, 2, 2]}
                maxBarSize={44}
                animationDuration={550}
              />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </motion.section>
  );
}
