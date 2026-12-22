import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Lock, Table2, TrendingDown, TrendingUp } from 'lucide-react';
import type { ERPDatabase, PlanDefinition, Station } from '../types';
import { buildCashRows, buildWasherRows, type ReportRow } from '../lib/reportRows';
import { formatXof } from '../lib/p2';
import {
  buildBayProfitabilityRows,
  buildConsolidatedStationRows,
  buildPeriodComparison,
  periodBounds,
  type ReportPeriod,
} from '../utils/reports';

interface Props {
  db: ERPDatabase;
  station: Station;
  stations: Station[];
  plan: PlanDefinition;
  canViewFinancials: boolean;
  onUpgrade: () => void;
  notify: (message: string) => void;
}

type ReportKind = 'comparison' | 'bays' | 'cash' | 'washers' | 'stations';

const money = (value: number) => formatXof(Math.round(value));

function Delta({ current, previous, currency = true, inverse = false, dark = false }: { current: number; previous: number; currency?: boolean; inverse?: boolean; dark?: boolean }) {
  const difference = current - previous;
  const positive = difference >= 0;
  const favorable = inverse ? !positive : positive;
  const Icon = positive ? TrendingUp : TrendingDown;
  const tone = favorable
    ? dark ? 'text-emerald-300' : 'text-emerald-700'
    : dark ? 'text-rose-300' : 'text-rose-700';
  return <span className={`inline-flex items-center gap-1 text-[0.6875rem] font-bold ${tone}`}><Icon className="h-3.5 w-3.5" />{positive ? '+' : ''}{currency ? money(difference) : difference} vs période précédente</span>;
}

function TotalCard({ label, current, previous, dark = false, currency = true, inverse = false }: { label: string; current: number; previous: number; dark?: boolean; currency?: boolean; inverse?: boolean }) {
  return <div className={`rounded-2xl p-4 ${dark ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white'}`}><p className={`text-[0.6875rem] font-bold uppercase tracking-wide ${dark ? 'text-slate-300' : 'text-slate-500'}`}>{label}</p><p className="mt-2 font-mono text-xl font-extrabold">{currency ? money(current) : current}</p><div className="mt-2"><Delta current={current} previous={previous} currency={currency} inverse={inverse} dark={dark} /></div></div>;
}

export function ReportsView({ db, station, stations, plan, canViewFinancials, onUpgrade, notify }: Props) {
  const [kind, setKind] = useState<ReportKind>('comparison');
  const [period, setPeriod] = useState<ReportPeriod>('week');
  const [reference, setReference] = useState(() => new Date().toISOString().slice(0, 10));
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const proOnly = (kind === 'stations' || kind === 'washers') && plan.id !== 'pro';
  const bounds = useMemo(() => periodBounds(period, `${reference}T12:00:00.000Z`), [period, reference]);
  const comparison = useMemo(() => buildPeriodComparison(db, [station], bounds, period), [db, station, bounds, period]);
  const bayRows = useMemo(() => buildBayProfitabilityRows(db, station.id, bounds), [db, station.id, bounds]);
  const consolidatedRows = useMemo(() => buildConsolidatedStationRows(db, stations, bounds), [db, stations, bounds]);
  const rows = useMemo<ReportRow[]>(() => {
    if (kind === 'cash') return buildCashRows(db, station.id, from, to);
    if (kind === 'washers') return buildWasherRows(db, station.id, from, to);
    if (kind === 'stations') return consolidatedRows.map((row) => ({ Station: row.station, Tickets: row.tickets, 'CA net': row.revenue, 'Dépenses + avances': row.expenses, 'Paie versée': row.paidPayroll, 'Résultat net': row.net }));
    if (kind === 'bays') return bayRows.map((row) => ({ Baie: row.bay, Tickets: row.tickets, 'CA net': row.revenue, 'Commissions': row.commissions, 'Contribution': row.contribution }));
    return [
      { 'CA encaissé': comparison.current.revenue, 'Dépenses opérationnelles': comparison.current.operatingExpenses, 'Avances': comparison.current.advances, 'Paie versée': comparison.current.paidPayroll, 'Résultat net': comparison.current.net, 'Tickets payés': comparison.current.tickets },
      { 'CA encaissé': comparison.previous.revenue, 'Dépenses opérationnelles': comparison.previous.operatingExpenses, 'Avances': comparison.previous.advances, 'Paie versée': comparison.previous.paidPayroll, 'Résultat net': comparison.previous.net, 'Tickets payés': comparison.previous.tickets },
    ].map((row, index) => ({ Période: index === 0 ? `${bounds.from} → ${bounds.to}` : `${comparison.previousBounds.from} → ${comparison.previousBounds.to}`, ...row }));
  }, [db, kind, station.id, from, to, bayRows, comparison, bounds, consolidatedRows]);
  const isComparison = kind === 'comparison' || kind === 'bays' || kind === 'stations';
  const invalidDateRange = !isComparison && Boolean(from && to && from > to);
  const exportDisabled = proOnly || !rows.length || invalidDateRange;
  const title = kind === 'comparison' ? `Comparatif ${period === 'week' ? 'hebdomadaire' : 'mensuel'} · ${station.name}` : kind === 'bays' ? `Rentabilité par baie · ${station.name}` : kind === 'cash' ? `Journal de caisse · ${station.name}` : kind === 'washers' ? `Top laveurs · ${station.name}` : 'Consolidation multi-stations · Pro';
  const filename = `${title}-${new Date().toISOString().slice(0, 10)}`;

  const exportRows = async (format: 'csv' | 'excel' | 'pdf') => {
    try {
      if (proOnly) throw new Error('Ce rapport avancé est réservé au plan Pro.');
      if (invalidDateRange) throw new Error('La date de fin doit être postérieure ou égale à la date de début.');
      if (!rows.length) throw new Error('Aucune donnée pour cette période.');
      const exporters = await import('../lib/exports');
      if (format === 'csv') exporters.downloadCsv(rows, filename);
      if (format === 'excel') exporters.downloadExcel(rows, filename);
      if (format === 'pdf') await exporters.downloadPdf(title, rows, filename, isComparison ? `${bounds.from} → ${bounds.to}` : `${from || 'Début'} → ${to || 'Aujourd’hui'}`);
      notify(`Export ${format.toUpperCase()} généré.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Export impossible.');
    }
  };

  if (!canViewFinancials) {
    return <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm"><Lock className="mx-auto h-8 w-8 text-slate-400" /><h1 className="mt-4 font-display text-2xl font-extrabold text-slate-900">Rapports financiers masqués</h1><p className="mt-2 text-sm text-slate-600">Votre rôle ne dispose pas de la permission de consulter les montants ou d’exporter les rapports.</p></div>;
  }

  const selectKind = (next: ReportKind) => setKind(next);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="font-display text-2xl font-extrabold text-slate-900">Rapports & Exports</h1><p className="mt-1 text-sm text-slate-600">Comparatifs, marge par baie et exports CSV, Excel ou PDF.</p></div>
        <div className="flex gap-2">
          <button type="button" disabled={exportDisabled} onClick={() => void exportRows('csv')} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 disabled:opacity-40"><Table2 className="h-4 w-4" />CSV</button>
          <button type="button" disabled={exportDisabled} onClick={() => void exportRows('excel')} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 disabled:opacity-40"><FileSpreadsheet className="h-4 w-4" />Excel</button>
          <button type="button" disabled={exportDisabled} onClick={() => void exportRows('pdf')} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-3 py-2.5 text-xs font-bold text-white disabled:opacity-40"><FileText className="h-4 w-4" />PDF</button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {([
          { id: 'comparison', label: 'Comparatifs' },
          { id: 'bays', label: 'Rentabilité par baie' },
          { id: 'cash', label: 'Journal de caisse' },
          { id: 'washers', label: 'Top laveurs' },
          { id: 'stations', label: 'Multi-stations · Pro' },
        ] as { id: ReportKind; label: string }[]).map((item) => <button key={item.id} type="button" onClick={() => selectKind(item.id)} className={`rounded-xl px-4 py-2.5 text-xs font-bold ${kind === item.id ? 'bg-sky-600 text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>{item.label}{(item.id === 'stations' || item.id === 'washers') && plan.id !== 'pro' ? ' · Pro' : ''}</button>)}
      </div>

      {proOnly ? (
        <section className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm"><Lock className="mx-auto h-8 w-8 text-sky-700" /><h2 className="mt-4 font-display text-2xl font-extrabold text-slate-900">{kind === 'stations' ? 'Consolidation multi-stations Pro' : 'Top laveurs · Rapports Pro'}</h2><p className="mx-auto mt-2 max-w-md text-sm text-slate-600">Les comparatifs et la marge par baie restent disponibles. Ce rapport avancé et ses exports sont réservés au plan Professionnel.</p><button type="button" onClick={onUpgrade} className="mt-5 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-bold text-white">Passer en Pro</button></section>
      ) : (
        <>
          {isComparison && (
            <section className="flex flex-wrap items-end gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex rounded-xl bg-slate-100 p-1"><button type="button" onClick={() => setPeriod('week')} className={`rounded-lg px-3 py-2 text-xs font-bold ${period === 'week' ? 'bg-white text-sky-700 shadow-sm' : 'text-slate-600'}`}>Hebdomadaire</button><button type="button" onClick={() => setPeriod('month')} className={`rounded-lg px-3 py-2 text-xs font-bold ${period === 'month' ? 'bg-white text-sky-700 shadow-sm' : 'text-slate-600'}`}>Mensuel</button></div>
              <label className="text-xs font-semibold text-slate-500">Semaine ou mois de<input type="date" value={reference} onChange={(event) => { if (event.target.value) setReference(event.target.value); }} className="mt-1 block rounded-xl border border-slate-300 px-3 py-2 text-sm" /></label>
              <span className="pb-2 text-xs font-semibold text-slate-600">{bounds.from} → {bounds.to}</span>
            </section>
          )}

          {kind === 'comparison' && (
            <>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <TotalCard label="CA encaissé" current={comparison.current.revenue} previous={comparison.previous.revenue} dark />
                <TotalCard label="Résultat net" current={comparison.current.net} previous={comparison.previous.net} />
                <TotalCard label="Dépenses + paie" current={comparison.current.operatingExpenses + comparison.current.advances + comparison.current.paidPayroll} previous={comparison.previous.operatingExpenses + comparison.previous.advances + comparison.previous.paidPayroll} inverse />
                <TotalCard label="Tickets payés" current={comparison.current.tickets} previous={comparison.previous.tickets} currency={false} />
              </div>
              <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-display text-lg font-bold text-slate-900">Période sélectionnée</h2><p className="mt-1 text-xs text-slate-500">{bounds.from} → {bounds.to} · tickets payés et non annulés</p></div><span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-bold text-sky-700">{comparison.current.tickets} ticket(s)</span></div><div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4"><Metric label="Dépenses opérationnelles" value={money(comparison.current.operatingExpenses)} /><Metric label="Avances laveurs" value={money(comparison.current.advances)} /><Metric label="Paie versée" value={money(comparison.current.paidPayroll)} /><Metric label="Ticket moyen" value={money(comparison.current.tickets ? comparison.current.revenue / comparison.current.tickets : 0)} /></div></section>
              <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-display text-lg font-bold text-slate-900">Période précédente</h2><p className="mt-1 text-xs text-slate-500">{comparison.previousBounds.from} → {comparison.previousBounds.to} · {period === 'month' ? 'mois calendaire précédent' : 'même durée'}</p><div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4"><Metric label="CA encaissé" value={money(comparison.previous.revenue)} /><Metric label="Résultat net" value={money(comparison.previous.net)} /><Metric label="Dépenses opérationnelles" value={money(comparison.previous.operatingExpenses)} /><Metric label="Tickets payés" value={String(comparison.previous.tickets)} /></div></section>
            </>
          )}

          {kind === 'bays' && (
            <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm"><div className="border-b border-slate-100 p-5"><h2 className="font-display text-lg font-bold text-slate-900">Rentabilité par baie</h2><p className="mt-1 text-xs leading-relaxed text-slate-500">CA net moins commissions variables calculées sur les tickets de {bounds.from} à {bounds.to}. Les dépenses station, avances et salaires fixes ne sont pas ventilés par baie, car aucun identifiant de baie n’est enregistré dans les dépenses.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr><th className="px-4 py-3">Baie</th><th className="px-4 py-3 text-right">Tickets</th><th className="px-4 py-3 text-right">CA net</th><th className="px-4 py-3 text-right">Commissions</th><th className="px-4 py-3 text-right">Contribution</th></tr></thead><tbody className="divide-y divide-slate-100">{bayRows.map((row) => <tr key={row.bayId}><td className="px-4 py-3 font-semibold text-slate-900">{row.bay}</td><td className="px-4 py-3 text-right">{row.tickets}</td><td className="px-4 py-3 text-right font-mono">{money(row.revenue)}</td><td className="px-4 py-3 text-right font-mono">{money(row.commissions)}</td><td className={`px-4 py-3 text-right font-mono font-bold ${row.contribution < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{money(row.contribution)}</td></tr>)}{bayRows.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-slate-500">Aucun ticket payé sur cette période.</td></tr>}</tbody></table></div></section>
          )}

          {kind === 'stations' && (
            <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm"><div className="border-b border-slate-100 p-5"><h2 className="font-display text-lg font-bold text-slate-900">Vue consolidée multi-stations · Pro</h2><p className="mt-1 text-xs text-slate-500">{bounds.from} → {bounds.to} · résultat après dépenses, avances et paie versée</p></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr><th className="px-4 py-3">Station</th><th className="px-4 py-3 text-right">Tickets</th><th className="px-4 py-3 text-right">CA net</th><th className="px-4 py-3 text-right">Dépenses + avances</th><th className="px-4 py-3 text-right">Paie versée</th><th className="px-4 py-3 text-right">Résultat net</th></tr></thead><tbody className="divide-y divide-slate-100">{consolidatedRows.map((row) => <tr key={row.stationId}><td className="px-4 py-3 font-semibold text-slate-900">{row.station}</td><td className="px-4 py-3 text-right">{row.tickets}</td><td className="px-4 py-3 text-right font-mono">{money(row.revenue)}</td><td className="px-4 py-3 text-right font-mono">{money(row.expenses)}</td><td className="px-4 py-3 text-right font-mono">{money(row.paidPayroll)}</td><td className={`px-4 py-3 text-right font-mono font-bold ${row.net < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{money(row.net)}</td></tr>)}</tbody></table></div></section>
          )}

          {!isComparison && (
            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-xs font-semibold text-slate-500">Du<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="mt-1 block rounded-xl border border-slate-300 px-3 py-2 text-sm" /></label>
                <label className="text-xs font-semibold text-slate-500">Au<input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="mt-1 block rounded-xl border border-slate-300 px-3 py-2 text-sm" /></label>
                {(from || to) && <button type="button" onClick={() => { setFrom(''); setTo(''); }} className="rounded-xl px-3 py-2 text-xs font-semibold text-sky-700">Effacer les filtres</button>}
                <span className="ml-auto text-xs text-slate-400">{rows.length} ligne{rows.length > 1 ? 's' : ''}</span>
              </div>
              {invalidDateRange && <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">La date de fin doit être postérieure ou égale à la date de début.</p>}
              <div className="mt-5 overflow-x-auto">
                {rows.length ? <table className="w-full min-w-[600px] text-left text-sm"><thead><tr className="border-b border-slate-100 text-[0.6875rem] uppercase tracking-wide text-slate-400">{Object.keys(rows[0]!).map((header) => <th key={header} className="py-3 pr-4">{header}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index} className="border-b border-slate-50 last:border-0">{Object.entries(row).map(([header, value]) => <td key={header} className={`py-3 pr-4 ${typeof value === 'number' ? 'font-semibold tabular-nums' : ''}`}>{typeof value === 'number' && !['Tickets', 'Lavages'].includes(header) ? formatXof(value) : value}</td>)}</tr>)}</tbody></table> : <div className="py-12 text-center"><Download className="mx-auto h-8 w-8 text-slate-300" /><p className="mt-3 text-sm text-slate-500">Aucune donnée pour cette sélection.</p></div>}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl bg-slate-50 p-3"><p className="text-[0.625rem] font-bold uppercase tracking-wide text-slate-400">{label}</p><p className="mt-2 font-mono font-bold text-slate-900">{value}</p></div>;
}
