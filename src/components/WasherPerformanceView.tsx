import { useState } from 'react';
import { Award, TrendingUp, Users } from 'lucide-react';
import type { Washer, WasherPerformance } from '../types';
import { formatFCFA } from '../utils/format';

interface Props {
  stationId: string;
  washers: Washer[];
  performances: WasherPerformance[];
  onGeneratePerformance: (washerId: string, periodStart: string, periodEnd: string) => void;
}

function scoreColor(score: number) {
  if (score >= 80) return 'text-emerald-700 bg-emerald-50 border-emerald-100';
  if (score >= 60) return 'text-amber-700 bg-amber-50 border-amber-100';
  return 'text-rose-700 bg-rose-50 border-rose-100';
}

export function WasherPerformanceView({
  stationId,
  washers,
  performances,
  onGeneratePerformance,
}: Props) {
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().slice(0, 10);
  const end = new Date(today.getFullYear(), today.getMonth() + 1, 0).toISOString().slice(0, 10);
  const [periodStart, setPeriodStart] = useState(start);
  const [periodEnd, setPeriodEnd] = useState(end);

  const stationPerformances = performances.filter(
    (p) => p.stationId === stationId && p.periodStart === periodStart && p.periodEnd === periodEnd
  );

  const washerById = new Map(washers.map((w) => [w.id, w]));

  const leaderboard = stationPerformances
    .map((p) => {
      const washer = washerById.get(p.washerId);
      return { ...p, washer };
    })
    .sort((a, b) => (b.efficiencyScore ?? 0) - (a.efficiencyScore ?? 0) || b.washesCount - a.washesCount);

  const totalWashes = leaderboard.reduce((sum, p) => sum + p.washesCount, 0);
  const totalRevenue = leaderboard.reduce((sum, p) => sum + p.revenueGenerated, 0);
  const avgEfficiency =
    leaderboard.length > 0
      ? Math.round(leaderboard.reduce((sum, p) => sum + (p.efficiencyScore ?? 0), 0) / leaderboard.length)
      : 0;

  const handleGenerate = (washerId: string) => {
    onGeneratePerformance(washerId, periodStart, periodEnd);
  };

  return (
    <section className="surface-elevated rounded-2xl p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Performance des laveurs</h2>
          <p className="text-xs text-slate-500">
            Nombre de lavages, revenu généré et score d’efficacité par période.
          </p>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
          <p className="text-[0.625rem] font-bold uppercase text-slate-700">Lavages du mois</p>
          <p className="mt-1 font-mono text-sm font-bold text-slate-900">{totalWashes}</p>
        </div>
        <div className="rounded-xl bg-sky-50 p-3 border border-sky-100">
          <p className="text-[0.625rem] font-bold uppercase text-sky-700">Revenu généré</p>
          <p className="mt-1 font-mono text-sm font-bold text-slate-900">{formatFCFA(totalRevenue)}</p>
        </div>
        <div className="rounded-xl bg-indigo-50 p-3 border border-indigo-100">
          <p className="text-[0.625rem] font-bold uppercase text-indigo-700">Efficacité moyenne</p>
          <p className="mt-1 font-mono text-sm font-bold text-slate-900">{avgEfficiency} / 100</p>
        </div>
        <div className="rounded-xl bg-emerald-50 p-3 border border-emerald-100">
          <p className="text-[0.625rem] font-bold uppercase text-emerald-700">Laveurs évalués</p>
          <p className="mt-1 font-mono text-sm font-bold text-slate-900">{leaderboard.length}</p>
        </div>
      </div>

      {/* Period selector + generate */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Début</label>
            <input
              type="date"
              required
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
              className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Fin</label>
            <input
              type="date"
              required
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none"
            />
          </div>
          <div className="flex gap-2">
            {washers.map((washer) => {
              const already = stationPerformances.some((p) => p.washerId === washer.id);
              return (
                <button
                  key={washer.id}
                  type="button"
                  disabled={already}
                  onClick={() => handleGenerate(washer.id)}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                    already
                      ? 'bg-slate-100 text-slate-400 border-slate-200'
                      : 'bg-sky-700 text-white border-sky-700 hover:bg-sky-800'
                  }`}
                >
                  {already ? 'Déjà généré' : washer.fullName}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Leaderboard */}
      <div className="rounded-xl border border-slate-200 overflow-hidden">
        <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-amber-600" />
            <h3 className="text-sm font-bold text-slate-900">Classement du mois</h3>
          </div>
          <span className="text-xs text-slate-500">{periodStart.slice(0, 7)}</span>
        </div>
        <div className="divide-y divide-slate-100">
          {leaderboard.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <Users className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-2 text-sm text-slate-500">Aucune performance générée pour cette période.</p>
              <p className="text-xs text-slate-400">
                Sélectionnez un laveur et cliquez sur « Générer » pour calculer ses statistiques.
              </p>
            </div>
          ) : (
            leaderboard.map((entry, index) => {
              const washer = entry.washer;
              if (!washer) return null;
              const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : `${index + 1}.`;
              return (
                <div key={entry.id} className="flex items-center justify-between gap-4 px-4 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-lg font-bold">{medal}</span>
                    <div>
                      <p className="font-semibold text-slate-900">{washer.fullName}</p>
                      <p className="text-xs text-slate-500">{washer.specialty}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-mono">
                    <div className="text-right min-w-[120px]">
                      <p className="text-slate-900">{entry.washesCount} lavages</p>
                      <p className="text-emerald-700 font-semibold">{formatFCFA(entry.revenueGenerated)}</p>
                    </div>
                    <div className="text-right min-w-[100px]">
                      <p className="text-slate-500">Ponctualité</p>
                      <p className="text-slate-900">{entry.onTimeRate ?? 0}%</p>
                    </div>
                    <div className="text-right min-w-[100px]">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.625rem] font-bold ${scoreColor(entry.efficiencyScore ?? 0)}`}
                      >
                        {entry.efficiencyScore ?? 0} / 100
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {!stationPerformances.length && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <TrendingUp className="mx-auto h-6 w-6 text-slate-400" />
          <p className="mt-2 text-sm font-semibold text-slate-900">Aucune performance pour cette période</p>
          <p className="mt-1 text-xs text-slate-500">
            Générez les performances par laveur pour afficher le classement et les tendances.
          </p>
        </div>
      )}
    </section>
  );
}
