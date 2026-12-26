import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { TrendingUp, Wallet, CarFront } from 'lucide-react';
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

function formatCompactFcfa(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1)}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(Math.round(value));
}

export function DailyWashChart({ tickets }: Props) {
  const isDark = useAppSelector((state) => state.ui.theme === 'dark');
  const tickColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark ? 'rgba(148,163,184,0.16)' : 'rgba(148,163,184,0.28)';
  const [rangeDays, setRangeDays] = useState<7 | 14>(7);
  const [showRevenue, setShowRevenue] = useState(true);
  const [showVehicles, setShowVehicles] = useState(true);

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
  const totalCompleted = data.reduce((s, d) => s + d.termines, 0);
  const totalRevenue = data.reduce((s, d) => s + d.recette, 0);
  const avgVehiclesPerDay = data.length > 0 ? (totalVehicles / data.length).toFixed(1) : '0';
  const avgRevenuePerDay = data.length > 0 ? Math.round(totalRevenue / data.length) : 0;
  const todayPoint = data[data.length - 1];

  const toggleSeries = (series: 'revenue' | 'vehicles') => {
    if (series === 'revenue') {
      if (showRevenue && !showVehicles) return;
      setShowRevenue((prev) => !prev);
    } else {
      if (showVehicles && !showRevenue) return;
      setShowVehicles((prev) => !prev);
    }
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.42, ease: MOTION_EASE }}
      className="surface-elevated rounded-2xl p-5 sm:p-6"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-700 mb-1">
            <TrendingUp className="h-4 w-4" />
            <span>Récapitulatif journalier</span>
          </div>
          <h2 className="font-display text-lg font-extrabold text-slate-900">
            Encaissements & véhicules lavés
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {rangeDays} derniers jours :{' '}
            <span className="font-mono font-semibold text-emerald-700">{formatFCFA(totalRevenue)}</span>
            {' · '}
            <span className="font-semibold text-slate-800">{totalVehicles} véhicules</span>
            {' '}({totalCompleted} livrés)
          </p>
        </div>

        {/* Range & Series Toggles */}
        <div className="flex flex-wrap items-center gap-2">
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

          <button
            type="button"
            aria-pressed={showRevenue}
            onClick={() => toggleSeries('revenue')}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              showRevenue
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-white text-slate-400 hover:text-slate-600'
            }`}
          >
            <span className={`h-2.5 w-2.5 rounded-sm ${showRevenue ? 'bg-emerald-500' : 'bg-slate-300'}`} />
            Encaissements
          </button>

          <button
            type="button"
            aria-pressed={showVehicles}
            onClick={() => toggleSeries('vehicles')}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              showVehicles
                ? 'border-sky-300 bg-sky-50 text-sky-800'
                : 'border-slate-200 bg-white text-slate-400 hover:text-slate-600'
            }`}
          >
            <span className={`h-2.5 w-2.5 rounded-full ${showVehicles ? 'bg-sky-600' : 'bg-slate-300'}`} />
            Véhicules
          </button>
        </div>
      </div>

      {/* Compact Daily Summary Strip */}
      <div className="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-xl border border-emerald-100 bg-emerald-50/70 px-3.5 py-2.5">
          <div>
            <p className="text-[0.6875rem] font-semibold text-emerald-800">Encaissé aujourd’hui</p>
            <p className="font-display text-base font-extrabold tabular-nums text-emerald-950">
              {formatFCFA(todayPoint?.recette ?? 0)}
            </p>
          </div>
          <Wallet className="h-4 w-4 shrink-0 text-emerald-600" />
        </div>
        <div className="flex items-center justify-between rounded-xl border border-sky-100 bg-sky-50/70 px-3.5 py-2.5">
          <div>
            <p className="text-[0.6875rem] font-semibold text-sky-800">Véhicules aujourd’hui</p>
            <p className="font-display text-base font-extrabold tabular-nums text-sky-950">
              {todayPoint?.vehicules ?? 0}
              <span className="ml-1.5 text-xs font-semibold text-sky-700">
                ({todayPoint?.termines ?? 0} livrés)
              </span>
            </p>
          </div>
          <CarFront className="h-4 w-4 shrink-0 text-sky-600" />
        </div>
        <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5">
          <div>
            <p className="text-[0.6875rem] font-semibold text-slate-600">Moyenne / jour</p>
            <p className="font-display text-base font-extrabold tabular-nums text-slate-900">
              {formatFCFA(avgRevenuePerDay)}
              <span className="ml-1.5 text-xs font-semibold text-slate-500">
                · {avgVehiclesPerDay} véh.
              </span>
            </p>
          </div>
          <TrendingUp className="h-4 w-4 shrink-0 text-slate-500" />
        </div>
      </div>

      {/* Combined Chart Canvas */}
      <div className="h-[270px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 10, right: 6, left: -10, bottom: 0 }}>
            <defs>
              <linearGradient id="revenueBarFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity={0.92} />
                <stop offset="100%" stopColor="#059669" stopOpacity={0.72} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: '0.75rem', fill: tickColor }}
              axisLine={{ stroke: gridColor }}
              tickLine={false}
            />
            {showRevenue && (
              <YAxis
                yAxisId="revenue"
                orientation="left"
                tickFormatter={formatCompactFcfa}
                tick={{ fontSize: '0.7rem', fill: tickColor }}
                axisLine={false}
                tickLine={false}
                width={44}
              />
            )}
            {showVehicles && (
              <YAxis
                yAxisId="vehicles"
                orientation={showRevenue ? 'right' : 'left'}
                allowDecimals={false}
                tick={{ fontSize: '0.7rem', fill: tickColor }}
                axisLine={false}
                tickLine={false}
                width={32}
              />
            )}
            <Tooltip
              cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(2,132,199,0.06)' }}
              content={({ active, payload }) => {
                if (!active || !payload || !payload.length) return null;
                const pt = payload[0]!.payload as DayPoint;
                return (
                  <div className="surface-obsidian rounded-xl px-4 py-3 text-white min-w-[195px]">
                    <p className="text-xs font-medium text-sky-300">{pt.fullDate}</p>
                    <div className="mt-2 flex items-baseline justify-between gap-4">
                      <span className="text-xs text-slate-300">Encaissements</span>
                      <span className="font-mono text-sm font-extrabold tabular-nums text-emerald-300">
                        {formatFCFA(pt.recette)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-baseline justify-between gap-4 text-xs">
                      <span className="text-slate-300">Véhicules</span>
                      <span className="font-display text-sm font-extrabold tabular-nums text-sky-300">
                        {pt.vehicules}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-baseline justify-between gap-4 text-xs">
                      <span className="text-slate-400">Livrés</span>
                      <span className="font-mono font-semibold tabular-nums text-white">
                        {pt.termines}
                      </span>
                    </div>
                  </div>
                );
              }}
            />
            {showRevenue && (
              <Bar
                yAxisId="revenue"
                dataKey="recette"
                name="Encaissements"
                fill="url(#revenueBarFill)"
                radius={[8, 8, 2, 2]}
                maxBarSize={38}
                animationDuration={500}
              />
            )}
            {showVehicles && (
              <Line
                yAxisId="vehicles"
                type="monotone"
                dataKey="vehicules"
                name="Véhicules lavés"
                stroke="#0284c7"
                strokeWidth={3}
                dot={{ r: 4, fill: '#0284c7', stroke: '#ffffff', strokeWidth: 2 }}
                activeDot={{ r: 6, fill: '#0284c7', stroke: '#ffffff', strokeWidth: 2 }}
                animationDuration={500}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </motion.section>
  );
}
