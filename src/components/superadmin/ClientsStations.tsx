import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  Mail,
  MapPin,
  Phone,
  RotateCcw,
  Search,
  ShieldCheck,
  UserRound,
  Users,
  XCircle,
} from 'lucide-react';
import type {
  AccountStatus,
  Station,
  SubscriptionRequest,
  UserAccount,
  UserRole,
} from '../../types';
import { PLANS } from '../../constants';
import { formatFCFA, formatTrialCountdown } from '../../utils/format';
import { EmptyState } from '../QueryState';
import {
  Badge,
  Panel,
  PanelHeader,
  PLAN_LABELS,
  ROLE_LABELS,
  STATUS_LABELS,
  StatusBadge,
  formatDateTime,
  roleTone,
} from './ui';

interface Props {
  users: UserAccount[];
  stations: Station[];
  requests: SubscriptionRequest[];
  nowMs: number;
  onUpdateUserStatus: (userId: string, status: AccountStatus) => void;
  onExtendTrial: (userId: string, days: number) => void;
  onOpenPayments?: () => void;
}

const ROLE_FILTERS: Array<{ value: 'all' | UserRole; label: string }> = [
  { value: 'owner', label: 'Propriétaires' },
  { value: 'all', label: 'Tous les profils' },
  { value: 'manager', label: 'Gérants' },
  { value: 'cashier', label: 'Caissiers' },
  { value: 'super_admin', label: 'Webmasters' },
];

export function SuperAdminClientsStations({
  users,
  stations,
  requests,
  nowMs,
  onUpdateUserStatus,
  onExtendTrial,
  onOpenPayments,
}: Props) {
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('owner');
  const [statusFilter, setStatusFilter] = useState<'all' | AccountStatus>('all');
  const [selectedId, setSelectedId] = useState(users[0]?.id ?? '');

  const stationsByOwner = useMemo(() => {
    const map = new Map<string, Station[]>();
    for (const station of stations) {
      map.set(station.ownerId, [...(map.get(station.ownerId) ?? []), station]);
    }
    return map;
  }, [stations]);

  const filteredUsers = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('fr-FR');
    return users
      .filter((user) => roleFilter === 'all' || user.role === roleFilter)
      .filter((user) => statusFilter === 'all' || user.status === statusFilter)
      .filter((user) => {
        if (!normalized) return true;
        const ownerStations = stationsByOwner.get(user.id) ?? [];
        return [user.fullName, user.email, user.phone, user.city, ROLE_LABELS[user.role], ...ownerStations.map((station) => `${station.name} ${station.commune} ${station.city}`)]
          .join(' ')
          .toLocaleLowerCase('fr-FR')
          .includes(normalized);
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [users, query, roleFilter, statusFilter, stationsByOwner]);

  const selected = filteredUsers.find((user) => user.id === selectedId)
    ?? filteredUsers[0]
    ?? users.find((user) => user.id === selectedId)
    ?? users.find((user) => user.role === 'owner')
    ?? users[0];
  const selectedStations = selected ? stationsByOwner.get(selected.id) ?? [] : [];
  const selectedRequests = selected
    ? requests.filter((request) => request.userId === selected.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : [];
  const linkedOwner = selected?.ownerId ? users.find((user) => user.id === selected.ownerId) : undefined;
  const trial = selected ? formatTrialCountdown(selected.trialEndsAt, nowMs) : null;

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-sky-700"><Users className="h-4 w-4" />Annuaire réseau</div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">Clients & stations</h1>
          <p className="mt-1 text-sm text-slate-500">Recherchez un compte, consultez ses stations et gérez son statut.</p>
        </div>
        <Badge tone="sky">{users.length} profil(s) · {stations.length} station(s)</Badge>
      </div>

      <Panel className="p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_220px_190px]">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Nom, e-mail, téléphone, station ou ville…"
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-sky-600 focus:ring-4 focus:ring-sky-500/10"
            />
          </label>
          <select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value as 'all' | UserRole)} className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm outline-none focus:border-sky-600">
            {ROLE_FILTERS.map((filter) => <option key={filter.value} value={filter.value}>{filter.label}</option>)}
          </select>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'all' | AccountStatus)} className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm outline-none focus:border-sky-600">
            <option value="all">Tous les statuts</option>
            {(Object.keys(STATUS_LABELS) as AccountStatus[]).map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
          </select>
        </div>
      </Panel>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel className="overflow-hidden">
          <PanelHeader title="Profils" description={`${filteredUsers.length} résultat(s) dans cette vue.`} />
          <div className="divide-y divide-slate-100">
            {filteredUsers.length === 0 ? (
              <div className="p-5"><EmptyState title="Aucun profil trouvé" message="Modifiez la recherche ou les filtres." /></div>
            ) : filteredUsers.map((user) => {
              const userStations = stationsByOwner.get(user.id) ?? [];
              const isSelected = selected?.id === user.id;
              return (
                <button
                  key={user.id}
                  type="button"
                  onClick={() => setSelectedId(user.id)}
                  className={`flex w-full items-center gap-3 px-5 py-4 text-left transition-colors ${isSelected ? 'bg-sky-50' : 'hover:bg-slate-50'}`}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600"><UserRound className="h-5 w-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-bold text-slate-900">{user.fullName}</span>
                      <Badge tone={roleTone(user.role)}>{ROLE_LABELS[user.role]}</Badge>
                    </span>
                    <span className="mt-1 block truncate text-xs text-slate-500">{user.email} · {user.city}</span>
                    <span className="mt-1 block text-[0.6875rem] text-slate-400">{userStations.length} station(s) · {PLAN_LABELS[user.plan]}</span>
                  </span>
                  <StatusBadge status={user.status} />
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                </button>
              );
            })}
          </div>
        </Panel>

        {selected ? (
          <div className="min-w-0 space-y-5 xl:sticky xl:top-4">
            <Panel>
              <PanelHeader title="Fiche du profil" description={selected.email} action={<StatusBadge status={selected.status} />} />
              <div className="space-y-4 p-5">
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-100 text-sky-700"><UserRound className="h-5 w-5" /></span>
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">{selected.fullName}</h2>
                    <div className="mt-1 flex flex-wrap gap-2"><Badge tone={roleTone(selected.role)}>{ROLE_LABELS[selected.role]}</Badge><Badge tone="slate">{PLAN_LABELS[selected.plan]}</Badge></div>
                  </div>
                </div>
                <div className="space-y-2 text-xs text-slate-600">
                  <p className="flex items-center gap-2"><Mail className="h-3.5 w-3.5 text-slate-400" />{selected.email}</p>
                  <p className="flex items-center gap-2"><Phone className="h-3.5 w-3.5 text-slate-400" />{selected.phone || 'Téléphone non renseigné'}</p>
                  <p className="flex items-center gap-2"><MapPin className="h-3.5 w-3.5 text-slate-400" />{selected.city}</p>
                  <p className="flex items-center gap-2"><Calendar className="h-3.5 w-3.5 text-slate-400" />Inscription le {formatDateTime(selected.createdAt)}</p>
                </div>
                {linkedOwner && <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">Rattaché au propriétaire <strong>{linkedOwner.fullName}</strong>.</p>}
                {selected.role === 'owner' && selected.plan === 'free_trial' && trial && (
                  <div className={`rounded-xl p-3 text-xs ${trial.expired ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'}`}>
                    Essai : <strong>{trial.label}</strong>
                  </div>
                )}
                {selected.role === 'owner' && (
                  <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                    {selected.status === 'active' ? (
                      <button type="button" onClick={() => onUpdateUserStatus(selected.id, 'suspended')} className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700"><XCircle className="h-3.5 w-3.5" />Suspendre</button>
                    ) : (
                      <button type="button" onClick={() => onUpdateUserStatus(selected.id, 'active')} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white"><CheckCircle2 className="h-3.5 w-3.5" />Activer</button>
                    )}
                    {selected.plan === 'free_trial' && (
                      <button type="button" onClick={() => onExtendTrial(selected.id, 5)} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700"><RotateCcw className="h-3.5 w-3.5" />+5 jours</button>
                    )}
                  </div>
                )}
                {selected.role !== 'owner' && (
                  <p className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-500">Les rôles opérationnels sont rattachés à un propriétaire. Leur attribution reste gérée par les invitations envoyées par e-mail.</p>
                )}
              </div>
            </Panel>

            <Panel>
              <PanelHeader title={`Stations (${selectedStations.length})`} description="Stations rattachées à ce profil." />
              <div className="space-y-3 p-4">
                {selectedStations.length === 0 ? <p className="py-4 text-center text-xs text-slate-500">Aucune station rattachée.</p> : selectedStations.map((station) => (
                  <div key={station.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="flex items-start gap-2"><Building2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" /><div><p className="text-sm font-bold text-slate-900">{station.name}</p><p className="mt-1 text-xs text-slate-500">{station.commune} · {station.city}</p></div></div>
                    <div className="mt-3 space-y-1 text-[0.6875rem] text-slate-500"><p>Téléphone : {station.phone || '—'}</p><p>Gérant : {station.managerName || '—'} · {station.managerPhone || '—'}</p><p>Horaires : {station.openingHours || '—'} · Commission : {station.commissionRate}%</p></div>
                  </div>
                ))}
              </div>
            </Panel>

            <Panel>
              <PanelHeader title={`Demandes (${selectedRequests.length})`} description="Historique des abonnements de ce profil." action={onOpenPayments ? <button type="button" onClick={onOpenPayments} className="text-xs font-bold text-sky-700">Ouvrir</button> : undefined} />
              <div className="divide-y divide-slate-100">
                {selectedRequests.length === 0 ? <p className="p-5 text-center text-xs text-slate-500">Aucune demande.</p> : selectedRequests.slice(0, 5).map((request) => (
                  <div key={request.id} className="px-4 py-3">
                    <div className="flex items-center justify-between gap-2"><p className="text-xs font-bold text-slate-800">{PLANS[request.currentPlan].name} → {PLANS[request.requestedPlan].name}</p><Badge tone={request.status === 'approved' ? 'emerald' : request.status === 'rejected' ? 'rose' : 'amber'}>{request.status === 'approved' ? 'Approuvée' : request.status === 'rejected' ? 'Refusée' : 'En attente'}</Badge></div>
                    <p className="mt-1 text-[0.6875rem] text-slate-500">{formatFCFA(request.amount)} · {formatDateTime(request.createdAt)}</p>
                  </div>
                ))}
              </div>
            </Panel>
          </div>
        ) : <Panel className="p-5"><EmptyState title="Sélectionnez un profil" message="Choisissez un client dans la liste pour consulter sa fiche." /></Panel>}
      </div>

      <div className="flex items-start gap-2 rounded-2xl border border-sky-100 bg-sky-50 p-4 text-xs leading-relaxed text-sky-800"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" /><span>Les actions de statut et d’essai utilisent les callbacks administrateur existants. Aucun rôle ou permission n’est modifié depuis cette fiche.</span></div>
    </div>
  );
}
