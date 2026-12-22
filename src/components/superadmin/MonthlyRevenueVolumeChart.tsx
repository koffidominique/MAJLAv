import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  CalendarRange,
  CarFront,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type {
  PaymentIntent,
  Station,
  SubscriptionRequest,
  WashTicket,
} from '../../types';
import { useAppSelector } from '../../store/app';
import { ticketNetAmount } from '../../lib/p2';
import { formatFCFA } from '../../utils/format';
import { MOTION_EASE, MOTION_SPRING } from '../MotionPrimitives';
import { Panel } from './ui';

type RevenueMode = 'total' | 'lavages' | 'abonnements';
type RangeMonths = 6 | 12;

interface MonthPoint {
  monthKey: string;
  label: string;
  fullLabel: string;
  volume: number;
  completedVolume: number;
  washRevenue: number;
  subscriptionRevenue: number;
  totalRevenue: number;
  displayRevenue: number;
  avgTicket: number;
}

export interface MonthlyRevenueVolumeChartProps {
  tickets: WashTicket[];
  stations: Station[];
  paymentIntents: PaymentIntent[];
  requests: SubscriptionRequest[];
  nowMs: number;
}

function toMonthKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function formatCompactFCFA(value: number): string {
  if (value === 0) return '0';
  if (Math.abs(value) >= 1_000_000) {
    return `${(value / 1_000_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })}M`;
  }
  if (Math.abs(value) >= 1_000) {
    return `${Math.round(value / 1_000)}k`;
  }
  return String(Math.round(value));
}

function computeDeltaPercent(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 100);
}

export function MonthlyRevenueVolumeChart({
  tickets,
  stations,
  paymentIntents,
  requests,
  nowMs,
}: MonthlyRevenueVolumeChartProps) {
  const theme = useAppSelector((state) => state.ui.theme);
  const isDark = theme === 'dark';

  const [rangeMonths, setRangeMonths] = useState<RangeMonths>(6);
  const [selectedStationId, setSelectedStationId] = useState<string>('all');
  const [revenueMode, setRevenueMode] = useState<RevenueMode>('total');

  const data = useMemo<MonthPoint[]>(() => {
    const anchor = new Date(nowMs);
    const startOfCurrentMonth = new Date(anchor.getFullYear(), anchor.getMonth(), 1);

    const washMap = new Map<string, { volume: number; completed: number; revenue: number }>();
    for (const ticket of tickets) {
      if (ticket.status === 'cancelled') continue;
      if (selectedStationId !== 'all' && ticket.stationId !== selectedStationId) continue;
      const date = new Date(ticket.completedAt ?? ticket.createdAt);
      if (!Number.isFinite(date.getTime())) continue;
      const key = toMonthKey(date);
      const entry = washMap.get(key) ?? { volume: 0, completed: 0, revenue: 0 };
      entry.volume += 1;
      if (ticket.status === 'completed') entry.completed += 1;
      if (ticket.paid) entry.revenue += ticketNetAmount(ticket);
      washMap.set(key, entry);
    }

    const intentSubMap = new Map<string, number>();
    for (const intent of paymentIntents) {
      if (intent.status !== 'succeeded') continue;
      if (selectedStationId !== 'all') continue;
      const date = new Date(intent.verifiedAt ?? intent.updatedAt ?? intent.startedAt);
      if (!Number.isFinite(date.getTime())) continue;
      const key = toMonthKey(date);
      intentSubMap.set(key, (intentSubMap.get(key) ?? 0) + intent.amount);
    }

    const approvedReqSubMap = new Map<string, number>();
    for (const req of requests) {
      if (req.status !== 'approved') continue;
      if (selectedStationId !== 'all') continue;
      const date = new Date(req.reviewedAt ?? req.createdAt);
      if (!Number.isFinite(date.getTime())) continue;
      const key = toMonthKey(date);
      approvedReqSubMap.set(key, (approvedReqSubMap.get(key) ?? 0) + req.amount);
    }

    const points: MonthPoint[] = [];
    for (let i = rangeMonths - 1; i >= 0; i--) {
      const date = new Date(startOfCurrentMonth.getFullYear(), startOfCurrentMonth.getMonth() - i, 1);
      const key = toMonthKey(date);
      const wash = washMap.get(key) ?? { volume: 0, completed: 0, revenue: 0 };
      const subFromIntents = intentSubMap.get(key) ?? 0;
      const subFromRequests = approvedReqSubMap.get(key) ?? 0;
      const subscriptionRevenue = selectedStationId === 'all'
        ? (subFromIntents > 0 ? subFromIntents : subFromRequests)
        : 0;
      const totalRevenue = wash.revenue + subscriptionRevenue;
      const displayRevenue = revenueMode === 'lavages'
        ? wash.revenue
        : revenueMode === 'abonnements'
          ? subscriptionRevenue
          : totalRevenue;

      const shortMonth = date
        .toLocaleDateString('fr-FR', { month: 'short' })
        .replace('.', '');
      const shortYear = String(date.getFullYear()).slice(-2);
      const fullLabel = date.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

      points.push({
        monthKey: key,
        label: `${shortMonth.charAt(0).toUpperCase()}${shortMonth.slice(1)} ${shortYear}`,
        fullLabel: `${fullLabel.charAt(0).toUpperCase()}${fullLabel.slice(1)}`,
        volume: wash.volume,
        completedVolume: wash.completed,
        washRevenue: wash.revenue,
        subscriptionRevenue,
        totalRevenue,
        displayRevenue,
        avgTicket: wash.volume > 0 ? Math.round(wash.revenue / wash.volume) : 0,
      });
    }
    return points;
  }, [tickets, paymentIntents, requests, nowMs, rangeMonths, selectedStationId, revenueMode]);

  const totalRevenue = data.reduce((sum, pt) => sum + pt.displayRevenue, 0);
  const totalVolume = data.reduce((sum, pt) => sum + pt.volume, 0);
  const totalWashRevenue = data.reduce((sum, pt) => sum + pt.washRevenue, 0);
  const avgBasket = totalVolume > 0 ? Math.round(totalWashRevenue / totalVolume) : 0;
  const bestMonth = data.reduce<MonthPoint | null>(
    (best, pt) => (!best || pt.displayRevenue > best.displayRevenue ? pt : best),
    null,
  );
  const currentMonth = data[data.length - 1];
  const previousMonth = data[data.length - 2];
  const revDelta = currentMonth && previousMonth
    ? computeDeltaPercent(currentMonth.displayRevenue, previousMonth.displayRevenue)
    : null;
  const volDelta = currentMonth && previousMonth
    ? computeDeltaPercent(currentMonth.volume, previousMonth.volume)
    : null;

  const hasAnyData = totalRevenue > 0 || totalVolume > 0;
  const gridStroke = isDark ? 'rgba(148,163,184,0.16)' : 'rgba(148,163,184,0.28)';
  const axisTickColor = isDark ? '#94a3b8' : '#475569';
  const revenueStroke = isDark ? '#38bdf8' : '#0284c7';
  const volumeBarColor = isDark ? '#6366f1' : '#0f172a';
  const trendLineColor = isDark ? '#34d399' : '#059669';

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.38, ease: MOTION_EASE }}
    >
      <Panel className="overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-sky-700">
              <BarChart3 className="h-4 w-4 shrink-0" />
              <span>Analyse réseau mensuelle</span>
            </div>
            <h2 className="font-display text-lg font-extrabold tracking-tight text-slate-900">
              Revenus mensuels &amp; volume de lavage
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {selectedStationId === 'all'
                ? 'Évolution consolidée des encaissements et du nombre de véhicules lavés sur le réseau.'
                : `Performance mensuelle de ${stations.find((s) => s.id === selectedStationId)?.name ?? 'la station sélectionnée'}.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Station Selector */}
            {stations.length > 0 && (
              <select
                value={selectedStationId}
                onChange={(event) => {
                  const nextId = event.target.value;
                  setSelectedStationId(nextId);
                  if (nextId !== 'all' && revenueMode === 'abonnements') {
                    setRevenueMode('lavages');
                  }
                }}
                aria-label="Filtrer par station"
                className="min-h-[36px] rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-sky-500"
              >
                <option value="all">Toutes les stations</option>
                {stations.map((station) => (
                  <option key={station.id} value={station.id}>
                    {station.name}
                  </option>
                ))}
              </select>
            )}

            {/* Revenue Source Filter */}
            <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1">
              {([
                { id: 'total', label: 'Total' },
                { id: 'lavages', label: 'Lavages' },
                ...(selectedStationId === 'all' ? [{ id: 'abonnements', label: 'Abos' }] : []),
              ] as Array<{ id: RevenueMode; label: string }>).map((mode) => {
                const active = revenueMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setRevenueMode(mode.id)}
                    className={`relative z-10 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                      active ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="admin-revenue-mode-pill"
                        transition={MOTION_SPRING}
                        className="absolute inset-0 -z-10 rounded-lg border border-slate-200/80 bg-white shadow-sm"
                      />
                    )}
                    {mode.label}
                  </button>
                );
              })}
            </div>

            {/* Range Toggle */}
            <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1">
              {([6, 12] as const).map((months) => {
                const active = rangeMonths === months;
                return (
                  <button
                    key={months}
                    type="button"
                    onClick={() => setRangeMonths(months)}
                    className={`relative z-10 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                      active ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="admin-range-months-pill"
                        transition={MOTION_SPRING}
                        className="absolute inset-0 -z-10 rounded-lg border border-slate-200/80 bg-white shadow-sm"
                      />
                    )}
                    <CalendarRange className="h-3 w-3" />
                    {months} mois
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 gap-3 border-b border-slate-100 bg-slate-50/60 px-5 py-3.5 lg:grid-cols-4">
          <div>
            <p className="flex items-center gap-1.5 text-[0.6875rem] font-medium text-slate-500">
              <Wallet className="h-3.5 w-3.5 text-sky-600" />
              Revenus ({rangeMonths} mois)
            </p>
            <p className="mt-1 font-display text-lg font-extrabold tabular-nums text-slate-900">
              {formatFCFA(totalRevenue)}
            </p>
            {revDelta !== null && (
              <p className={`mt-0.5 inline-flex items-center gap-1 text-[0.6875rem] font-semibold ${revDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                {revDelta >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                {revDelta >= 0 ? '+' : ''}{revDelta}% ce mois
              </p>
            )}
          </div>

          <div>
            <p className="flex items-center gap-1.5 text-[0.6875rem] font-medium text-slate-500">
              <CarFront className="h-3.5 w-3.5 text-violet-600" />
              Volume lavages
            </p>
            <p className="mt-1 font-display text-lg font-extrabold tabular-nums text-slate-900">
              {totalVolume.toLocaleString('fr-FR')}
            </p>
            {volDelta !== null && (
              <p className={`mt-0.5 inline-flex items-center gap-1 text-[0.6875rem] font-semibold ${volDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                {volDelta >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                {volDelta >= 0 ? '+' : ''}{volDelta}% ce mois
              </p>
            )}
          </div>

          <div>
            <p className="text-[0.6875rem] font-medium text-slate-500">Ticket moyen / lavage</p>
            <p className="mt-1 font-display text-lg font-extrabold tabular-nums text-slate-900">
              {formatFCFA(avgBasket)}
            </p>
            <p className="mt-0.5 text-[0.6875rem] text-slate-400">Sur tickets payés</p>
          </div>

          <div>
            <p className="text-[0.6875rem] font-medium text-slate-500">Mois record</p>
            <p className="mt-1 font-display text-lg font-extrabold tabular-nums text-slate-900">
              {bestMonth && bestMonth.displayRevenue > 0 ? bestMonth.label : '—'}
            </p>
            <p className="mt-0.5 text-[0.6875rem] font-mono text-slate-500">
              {bestMonth && bestMonth.displayRevenue > 0 ? formatFCFA(bestMonth.displayRevenue) : 'En attente de données'}
            </p>
          </div>
        </div>

        {/* Chart Area */}
        <div className="p-5">
          {/* Legend */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: volumeBarColor }} />
                Volume de lavages (axe droit)
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: revenueStroke }} />
                {revenueMode === 'lavages'
                  ? 'Revenus lavages (FCFA)'
                  : revenueMode === 'abonnements'
                    ? 'Revenus abonnements (FCFA)'
                    : 'Revenus totaux (FCFA)'}
              </span>
              {selectedStationId === 'all' && revenueMode === 'total' && (
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  <span className="h-0.5 w-4 rounded-full" style={{ backgroundColor: trendLineColor }} />
                  Abonnements
                </span>
              )}
            </div>
            {!hasAnyData && (
              <span className="text-[0.6875rem] text-slate-400">
                Aucun ticket ou paiement enregistré sur la période sélectionnée.
              </span>
            )}
          </div>

          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data} margin={{ top: 10, right: 8, left: -4, bottom: 0 }}>
                <defs>
                  <linearGradient id="adminRevenueAreaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={revenueStroke} stopOpacity={isDark ? 0.34 : 0.28} />
                    <stop offset="95%" stopColor={revenueStroke} stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="adminVolumeBarFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={volumeBarColor} stopOpacity={isDark ? 0.9 : 0.88} />
                    <stop offset="100%" stopColor={volumeBarColor} stopOpacity={isDark ? 0.45 : 0.62} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: '0.75rem', fill: axisTickColor }}
                  axisLine={{ stroke: gridStroke }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="revenue"
                  tickFormatter={formatCompactFCFA}
                  tick={{ fontSize: '0.6875rem', fill: axisTickColor }}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                />
                <YAxis
                  yAxisId="volume"
                  orientation="right"
                  allowDecimals={false}
                  tick={{ fontSize: '0.6875rem', fill: axisTickColor }}
                  axisLine={false}
                  tickLine={false}
                  width={36}
                />
                <Tooltip
                  cursor={{ fill: isDark ? 'rgba(56,189,248,0.08)' : 'rgba(2,132,199,0.06)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const point = payload[0]!.payload as MonthPoint;
                    return (
                      <div className="surface-obsidian min-w-[215px] rounded-xl px-4 py-3 text-white">
                        <p className="text-xs font-semibold text-sky-300">{point.fullLabel}</p>
                        <div className="mt-2 space-y-1 text-xs">
                          <div className="flex items-baseline justify-between gap-4">
                            <span className="text-slate-300">Revenus lavages</span>
                            <span className="font-mono font-semibold tabular-nums text-white">
                              {formatFCFA(point.washRevenue)}
                            </span>
                          </div>
                          {selectedStationId === 'all' && (
                            <div className="flex items-baseline justify-between gap-4">
                              <span className="text-slate-300">Abonnements SaaS</span>
                              <span className="font-mono font-semibold tabular-nums text-emerald-300">
                                {formatFCFA(point.subscriptionRevenue)}
                              </span>
                            </div>
                          )}
                          <div className="flex items-baseline justify-between gap-4 border-t border-white/10 pt-1.5">
                            <span className="font-semibold text-slate-200">Total affiché</span>
                            <span className="font-mono text-sm font-bold tabular-nums text-amber-300">
                              {formatFCFA(point.displayRevenue)}
                            </span>
                          </div>
                          <div className="flex items-baseline justify-between gap-4 border-t border-white/10 pt-1.5">
                            <span className="text-slate-300">Volume lavages</span>
                            <span className="font-display text-base font-extrabold tabular-nums text-white">
                              {point.volume}
                            </span>
                          </div>
                          <div className="flex items-baseline justify-between gap-4 text-[0.6875rem]">
                            <span className="text-slate-400">Terminés · Panier moy.</span>
                            <span className="font-mono tabular-nums text-slate-200">
                              {point.completedVolume} · {formatFCFA(point.avgTicket)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar
                  yAxisId="volume"
                  dataKey="volume"
                  name="Volume de lavages"
                  fill="url(#adminVolumeBarFill)"
                  radius={[6, 6, 2, 2]}
                  maxBarSize={36}
                  animationDuration={500}
                />
                <Area
                  yAxisId="revenue"
                  type="monotone"
                  dataKey="displayRevenue"
                  name="Revenus mensuels"
                  stroke={revenueStroke}
                  strokeWidth={2.5}
                  fill="url(#adminRevenueAreaFill)"
                  fillOpacity={1}
                  activeDot={{ r: 5, fill: revenueStroke, stroke: isDark ? '#0f172a' : '#ffffff', strokeWidth: 2 }}
                  animationDuration={550}
                />
                {selectedStationId === 'all' && revenueMode === 'total' && (
                  <Line
                    yAxisId="revenue"
                    type="monotone"
                    dataKey="subscriptionRevenue"
                    name="Abonnements SaaS"
                    stroke={trendLineColor}
                    strokeWidth={2}
                    dot={{ r: 3, fill: trendLineColor }}
                    activeDot={{ r: 5 }}
                    animationDuration={550}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </Panel>
    </motion.div>
  );
}
