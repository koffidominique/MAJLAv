import { useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  Filter,
  Lock,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type { AuditAction, AuditEntry, Station, UserAccount } from '../types';
import { formatXof } from '../lib/p2';
import { EmptyState } from './QueryState';

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  ticket_created: 'Création de ticket',
  ticket_cancelled: 'Annulation / suppression',
  ticket_status_changed: 'Changement de statut',
  ticket_paid: 'Encaissement',
  ticket_price_changed: 'Modification de prix',
  ticket_discount: 'Remise',
  pricing_changed: 'Modification des tarifs',
  branding_changed: 'Modification de l’identité visuelle',
  team_permissions_changed: 'Modification des permissions équipe',
  fleet_invoice_issued: 'Relevé flotte émis',
  fleet_invoice_paid: 'Facture flotte payée',
  cash_request_pending: 'Demande d’abonnement en attente',
  cash_webmaster_notified: 'Notification Webmaster créée',
  cash_payment_confirmed: 'Espèces confirmées',
  cash_request_rejected: 'Demande d’abonnement refusée',
  cash_reference_issued: 'Code cash protégé émis',
  cash_reference_revealed: 'Consultation historique (désactivée)',
  cash_reference_transmitted: 'Transmission de référence confirmée',
  cash_reference_revoked: 'Référence révoquée',
  cash_reference_attempt: 'Tentative de validation cash',
  cash_reference_failed: 'Tentative cash infructueuse',
  cash_reference_expired: 'Référence cash expirée',
  cash_subscription_activated: 'Abonnement cash activé',
};

const SENSITIVE_ACTIONS = new Set<AuditAction>([
  'ticket_cancelled',
  'ticket_paid',
  'ticket_price_changed',
  'ticket_discount',
  'pricing_changed',
  'team_permissions_changed',
  'fleet_invoice_paid',
]);

interface Props {
  entries: AuditEntry[];
  stations: Station[];
  currentUser: UserAccount;
}

interface AuditScope {
  stations: Station[];
  entries: AuditEntry[];
  allowed: boolean;
}

/**
 * Keep the scope in one place: owners see their own stations, webmasters see
 * the network, and operational roles never receive the global journal.
 */
export function getAuditLogScope(
  entries: AuditEntry[],
  stations: Station[],
  currentUser: UserAccount
): AuditScope {
  const isWebmaster = currentUser.role === 'super_admin';
  const isOwner = currentUser.role === 'owner';
  if (!isWebmaster && !isOwner) return { stations: [], entries: [], allowed: false };

  const scopedStations = isWebmaster
    ? stations
    : stations.filter((station) => station.ownerId === currentUser.id);
  const stationIds = new Set(scopedStations.map((station) => station.id));
  return {
    stations: scopedStations,
    entries: isWebmaster ? entries : entries.filter((entry) => entry.stationId
      ? stationIds.has(entry.stationId)
      : entry.actorId === currentUser.id),
    allowed: true,
  };
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value || '—';
  return date.toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
}

function dateBoundary(value: string, endOfDay: boolean): number {
  const date = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}`);
  return date.getTime();
}

export function AuditLogView({ entries, stations, currentUser }: Props) {
  const [query, setQuery] = useState('');
  const [action, setAction] = useState<AuditAction | 'all'>('all');
  const [stationId, setStationId] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const scope = useMemo(
    () => getAuditLogScope(entries, stations, currentUser),
    [entries, stations, currentUser]
  );

  const filteredEntries = useMemo(() => {
    if (!scope.allowed) return [];
    const normalizedQuery = query.trim().toLocaleLowerCase('fr-FR');
    const from = fromDate ? dateBoundary(fromDate, false) : null;
    const to = toDate ? dateBoundary(toDate, true) : null;
    const stationNames = new Map(scope.stations.map((station) => [station.id, station.name]));

    return scope.entries
      .filter((entry) => {
        if (action !== 'all' && entry.action !== action) return false;
        if (stationId !== 'all' && entry.stationId !== stationId) return false;
        const timestamp = new Date(entry.createdAt).getTime();
        if (from !== null && Number.isFinite(timestamp) && timestamp < from) return false;
        if (to !== null && Number.isFinite(timestamp) && timestamp > to) return false;
        if (!normalizedQuery) return true;
        const haystack = [
          entry.label,
          entry.actorName,
          entry.reason ?? '',
          entry.ticketId ?? '',
          entry.field ?? '',
          entry.oldValue ?? '',
          entry.newValue ?? '',
          entry.stationId ? stationNames.get(entry.stationId) ?? entry.stationId : 'Réseau / abonnement',
          AUDIT_ACTION_LABELS[entry.action],
        ].join(' ').toLocaleLowerCase('fr-FR');
        return haystack.includes(normalizedQuery);
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [scope, query, action, stationId, fromDate, toDate]);

  if (!scope.allowed) {
    return (
      <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center">
        <Lock className="mx-auto h-8 w-8 text-slate-400" />
        <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-900">Journal réservé au propriétaire et au webmaster</h1>
        <p className="mt-2 text-sm text-slate-500">Les permissions opérationnelles ne donnent pas accès à ce journal global.</p>
      </div>
    );
  }

  const stationNames = new Map(scope.stations.map((station) => [station.id, station.name]));
  const sensitiveCount = filteredEntries.filter((entry) => SENSITIVE_ACTIONS.has(entry.action)).length;
  const hasFilters = Boolean(query || action !== 'all' || stationId !== 'all' || fromDate || toDate);
  const resetFilters = () => {
    setQuery('');
    setAction('all');
    setStationId('all');
    setFromDate('');
    setToDate('');
  };

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-sky-700">
            <ShieldCheck className="h-4 w-4" />
            {currentUser.role === 'super_admin' ? 'Administration réseau' : 'Espace propriétaire'}
          </div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">Journal d’audit global</h1>
          <p className="mt-1 text-sm text-slate-600">
            {currentUser.role === 'super_admin' ? 'Toutes les stations et tous les clients.' : 'Les actions sensibles de vos stations.'}
          </p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700">
          <Lock className="h-3.5 w-3.5" />Lecture seule
        </span>
      </div>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3" aria-label="Résumé du journal">
        <div className="surface-elevated rounded-2xl p-4">
          <p className="text-xs font-medium text-slate-500">Entrées visibles</p>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-slate-900">{scope.entries.length}</p>
          <p className="mt-1 text-[0.6875rem] text-slate-400">Avant filtres</p>
        </div>
        <div className="surface-elevated-sky rounded-2xl p-4">
          <p className="text-xs font-medium text-sky-700">Résultats filtrés</p>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-sky-950">{filteredEntries.length}</p>
          <p className="mt-1 text-[0.6875rem] text-sky-700">{scope.stations.length} station(s) dans le périmètre</p>
        </div>
        <div className="surface-elevated-amber rounded-2xl p-4">
          <p className="text-xs font-medium text-amber-700">Actions sensibles</p>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-amber-950">{sensitiveCount}</p>
          <p className="mt-1 text-[0.6875rem] text-amber-700">Annulations, prix, remises et paiements</p>
        </div>
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-label="Filtres du journal">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-sm font-extrabold text-slate-900"><Filter className="h-4 w-4 text-sky-700" />Filtrer les actions</h2>
          {hasFilters && (
            <button type="button" onClick={resetFilters} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-bold text-slate-500 hover:bg-slate-100 hover:text-slate-900">
              <RotateCcw className="h-3.5 w-3.5" />Réinitialiser
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
          <label className="block xl:col-span-2">
            <span className="mb-1.5 block text-xs font-semibold text-slate-600">Recherche</span>
            <span className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Ticket, auteur, motif…"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-sky-600 focus:ring-4 focus:ring-sky-500/10"
              />
            </span>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-600">Action</span>
            <select value={action} onChange={(event) => setAction(event.target.value as AuditAction | 'all')} className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-sky-600">
              <option value="all">Toutes les actions</option>
              {(Object.keys(AUDIT_ACTION_LABELS) as AuditAction[]).map((value) => <option key={value} value={value}>{AUDIT_ACTION_LABELS[value]}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-600">Station</span>
            <select value={stationId} onChange={(event) => setStationId(event.target.value)} className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-sky-600">
              <option value="all">Toutes les stations</option>
              {scope.stations.map((station) => <option key={station.id} value={station.id}>{station.name} · {station.commune}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2 xl:col-span-1">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">Du</span>
              <span className="relative block"><Calendar className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" /><input aria-label="Date de début" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white py-2 pl-8 pr-1 text-xs outline-none focus:border-sky-600" /></span>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">Au</span>
              <input aria-label="Date de fin" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-sky-600" />
            </label>
          </div>
        </div>
      </section>

      <div className="flex items-center gap-2 rounded-2xl border border-sky-100 bg-sky-50 px-4 py-3 text-xs leading-relaxed text-sky-800">
        <ShieldCheck className="h-4 w-4 shrink-0" />
        <span>Les entrées sont horodatées et attribuées à leur auteur. Aucune modification ou suppression n’est proposée dans cette vue.</span>
      </div>

      <section className="min-w-0 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
          <h2 className="font-display text-sm font-extrabold text-slate-900">Actions enregistrées</h2>
          <span className="text-xs font-semibold text-slate-500">{filteredEntries.length} résultat(s)</span>
        </div>
        <div className="webmaster-table-scroll" tabIndex={0} role="region" aria-label="Actions enregistrées">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[0.625rem] uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3 font-semibold">Date & heure</th>
                <th className="px-4 py-3 font-semibold">Station</th>
                <th className="px-4 py-3 font-semibold">Action</th>
                <th className="px-4 py-3 font-semibold">Auteur</th>
                <th className="px-4 py-3 font-semibold">Détail</th>
                <th className="px-5 py-3 font-semibold">Motif / montant</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredEntries.map((entry) => {
                const sensitive = SENSITIVE_ACTIONS.has(entry.action);
                const hasChanges = entry.oldValue !== undefined || entry.newValue !== undefined;
                return (
                  <tr key={entry.id} className="align-top transition-colors hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-5 py-4 text-xs text-slate-500">{formatDate(entry.createdAt)}</td>
                    <td className="px-4 py-4"><span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700"><Building2 className="h-3.5 w-3.5 text-slate-400" />{entry.stationId ? stationNames.get(entry.stationId) ?? 'Station supprimée' : 'Réseau / abonnement'}</span></td>
                    <td className="px-4 py-4"><span className={`inline-flex rounded-lg px-2.5 py-1 text-[0.6875rem] font-bold ${sensitive ? 'bg-amber-100 text-amber-800' : 'bg-sky-50 text-sky-800'}`}>{AUDIT_ACTION_LABELS[entry.action]}</span></td>
                    <td className="px-4 py-4 text-xs font-semibold text-slate-700">{entry.actorName}</td>
                    <td className="max-w-[280px] px-4 py-4">
                      <p className="text-xs font-semibold text-slate-800">{entry.label}</p>
                      {entry.ticketId && <p className="mt-1 font-mono text-[0.625rem] text-slate-400">{entry.ticketId}</p>}
                      {hasChanges && <p className="mt-1 break-words text-[0.6875rem] text-slate-500">{String(entry.oldValue ?? '—')} → {String(entry.newValue ?? '—')}{entry.field ? ` · ${entry.field}` : ''}</p>}
                    </td>
                    <td className="max-w-[240px] px-5 py-4 text-xs text-slate-500">
                      {entry.reason && <p className="leading-relaxed">{entry.reason}</p>}
                      {entry.amount !== undefined && <p className="mt-1 font-mono font-bold text-slate-800">{formatXof(entry.amount)}</p>}
                      {!entry.reason && entry.amount === undefined && <span>—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filteredEntries.length === 0 && (
            <div className="p-5">
              <EmptyState
                title="Aucune action ne correspond à ces filtres"
                message="Élargissez la période ou réinitialisez les filtres."
              />
              {hasFilters && <div className="mt-4 text-center"><button type="button" onClick={resetFilters} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50">Réinitialiser les filtres</button></div>}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
