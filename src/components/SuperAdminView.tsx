import { useState, type FormEvent } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  Building2,
  LifeBuoy,
  Send,
  Users,
  Wallet,
  RotateCcw,
} from 'lucide-react';
import type {
  AccountStatus,
  PlanId,
  Station,
  SubscriptionRequest,
  SupportStatus,
  SupportTicket,
  UserAccount,
} from '../types';
import { PLANS } from '../constants';
import {
  formatDateShort,
  formatFCFA,
  formatTimeShort,
  formatTrialCountdown,
  getPaymentLabel,
} from '../utils/format';

interface Props {
  users: UserAccount[];
  stations: Station[];
  requests: SubscriptionRequest[];
  supportTickets: SupportTicket[];
  nowMs: number;
  onApproveRequest: (requestId: string, note: string) => void;
  onRejectRequest: (requestId: string, note: string) => void;
  onUpdateUserStatus: (userId: string, status: AccountStatus) => void;
  onChangeUserPlan: (userId: string, plan: PlanId) => void;
  onExtendTrial: (userId: string, days: number) => void;
  onReplySupport: (ticketId: string, body: string) => void;
  onUpdateSupportStatus: (ticketId: string, status: SupportStatus) => void;
}

export function SuperAdminView({
  users,
  stations,
  requests,
  supportTickets,
  nowMs,
  onApproveRequest,
  onRejectRequest,
  onUpdateUserStatus,
  onChangeUserPlan,
  onExtendTrial,
  onReplySupport,
  onUpdateSupportStatus,
}: Props) {
  const [tab, setTab] = useState<'requests' | 'accounts' | 'support'>('requests');
  const [adminNote, setAdminNote] = useState<Record<string, string>>({});
  const [selectedSupportId, setSelectedSupportId] = useState(supportTickets[0]?.id ?? '');
  const [replyBody, setReplyBody] = useState('');

  const owners = users.filter((u) => u.role === 'owner');
  const pendingRequests = requests.filter((r) => r.status === 'pending');
  const pendingAccounts = owners.filter((u) => u.status === 'pending_approval');
  const openSupport = supportTickets.filter((t) => t.status !== 'resolved');
  const mrr = owners
    .filter((u) => u.status === 'active')
    .reduce((sum, u) => sum + PLANS[u.plan].priceMonthly, 0);

  const selectedTicket =
    supportTickets.find((t) => t.id === selectedSupportId) ?? supportTickets[0];

  const handleSendReply = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyBody.trim()) return;
    onReplySupport(selectedTicket.id, replyBody.trim());
    setReplyBody('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-700 mb-1">
            <ShieldCheck className="h-4 w-4" />
            <span>Administration centrale · LavePro CI</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Espace Webmaster
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          <button
            type="button"
            onClick={() => setTab('requests')}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'requests' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Validations ({pendingRequests.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('accounts')}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'accounts' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Clients ({owners.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('support')}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'support' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Support ({openSupport.length})
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="surface-elevated rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Revenus mensuels (MRR)</span>
            <Wallet className="h-4 w-4 text-sky-700" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-slate-900 tabular-nums">
            {formatFCFA(mrr)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {owners.filter((u) => u.status === 'active').length} compte(s) actif(s)
          </p>
        </div>

        <div className="surface-elevated-amber rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Plans à valider</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-slate-900 tabular-nums">
            {pendingRequests.length}
          </p>
          <p className="mt-1 text-xs text-amber-700 font-medium">
            {pendingAccounts.length} inscription(s) en attente
          </p>
        </div>

        <div className="surface-elevated rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Stations enregistrées</span>
            <Building2 className="h-4 w-4 text-emerald-700" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-slate-900 tabular-nums">
            {stations.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Côte d’Ivoire</p>
        </div>

        <div className="surface-elevated-sky rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Tickets support ouverts</span>
            <LifeBuoy className="h-4 w-4 text-sky-700" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-slate-900 tabular-nums">
            {openSupport.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {openSupport.filter((t) => t.priority === 'urgent').length} urgent(s)
          </p>
        </div>
      </section>

      {/* TAB 1: SUBSCRIPTION REQUESTS */}
      {tab === 'requests' && (
        <div className="space-y-4">
          <div className="surface-elevated rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <h2 className="font-display text-base font-bold text-slate-900">
                Demandes d’activation & validation de plan
              </h2>
            </div>
            <div className="divide-y divide-slate-100">
              {requests.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">Aucune demande.</div>
              ) : (
                requests.map((req) => (
                  <div key={req.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold text-slate-900">
                          {req.ownerName}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="text-xs text-slate-600">{req.stationName} ({req.city})</span>
                      </div>
                      <p className="text-xs text-slate-600">
                        {PLANS[req.currentPlan].name} →{' '}
                        <span className="font-semibold text-sky-700">
                          {PLANS[req.requestedPlan].name}
                        </span>{' '}
                        · <span className="font-mono font-bold tabular-nums">{formatFCFA(req.amount)}</span>
                        {' · '}
                        {getPaymentLabel(req.paymentMethod)} · Réf.{' '}
                        <span className="font-mono font-semibold">{req.paymentReference}</span>
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {req.phone} · Reçue le {formatDateShort(req.createdAt)} à {formatTimeShort(req.createdAt)}
                      </p>
                    </div>

                    {req.status === 'pending' ? (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <input
                          type="text"
                          value={adminNote[req.id] ?? ''}
                          onChange={(e) => setAdminNote((prev) => ({ ...prev, [req.id]: e.target.value }))}
                          placeholder="Note (optionnel)..."
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-sky-600"
                        />
                        <button
                          type="button"
                          onClick={() => onApproveRequest(req.id, adminNote[req.id] ?? 'Paiement vérifié et plan activé.')}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Activer le plan
                        </button>
                        <button
                          type="button"
                          onClick={() => onRejectRequest(req.id, adminNote[req.id] ?? 'Référence de paiement introuvable.')}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Refuser
                        </button>
                      </div>
                    ) : (
                      <span
                        className={`text-xs font-semibold ${
                          req.status === 'approved' ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {req.status === 'approved' ? 'Activé & validé' : 'Refusé'}
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CLIENT ACCOUNTS */}
      {tab === 'accounts' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
            <Users className="h-4 w-4 text-slate-500" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Gestion des comptes clients & stations
            </h2>
          </div>
          {/* Mobile-first Client Account Cards */}
          <div className="md:hidden divide-y divide-slate-100">
            {owners.map((owner) => {
              const ownerStations = stations.filter((s) => s.ownerId === owner.id);
              const countdown = formatTrialCountdown(owner.trialEndsAt, nowMs);
              return (
                <div key={owner.id} className="p-4 space-y-3">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold text-slate-900">{owner.fullName}</p>
                      <span
                        className={`text-xs font-bold shrink-0 ${
                          owner.status === 'active'
                            ? 'text-emerald-700'
                            : owner.status === 'pending_approval'
                              ? 'text-amber-700'
                              : 'text-red-600'
                        }`}
                      >
                        {owner.status === 'active'
                          ? 'Actif'
                          : owner.status === 'pending_approval'
                            ? 'En attente'
                            : owner.status === 'suspended'
                              ? 'Suspendu'
                              : 'Expiré'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 break-all">{owner.email}</p>
                    <p className="text-xs text-slate-500">{owner.phone}</p>
                    <p className="text-[11px] font-medium text-sky-700 mt-1">
                      {ownerStations.map((s) => `${s.name} (${s.commune})`).join(' · ') || 'Aucune station'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={owner.plan}
                      onChange={(e) => onChangeUserPlan(owner.id, e.target.value as PlanId)}
                      className="flex-1 min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-sky-600"
                    >
                      <option value="free_trial">Gratuit (5j)</option>
                      <option value="starter">Starter (10 000 F)</option>
                      <option value="pro">Pro (25 000 F)</option>
                    </select>
                    {owner.plan === 'free_trial' && (
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                        {countdown.expired ? 'Expiré' : countdown.label}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {owner.plan === 'free_trial' && (
                      <button
                        type="button"
                        onClick={() => onExtendTrial(owner.id, 5)}
                        className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        +5 jours
                      </button>
                    )}
                    {owner.status !== 'active' ? (
                      <button
                        type="button"
                        onClick={() => onUpdateUserStatus(owner.id, 'active')}
                        className="flex-1 min-h-[40px] rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white"
                      >
                        Activer
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onUpdateUserStatus(owner.id, 'suspended')}
                        className="flex-1 min-h-[40px] rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
                      >
                        Suspendre
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Propriétaire & stations</th>
                  <th className="py-3 px-4">Plan</th>
                  <th className="py-3 px-4">Chrono / Statut</th>
                  <th className="py-3 px-4 text-right">Actions Admin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {owners.map((owner) => {
                  const ownerStations = stations.filter((s) => s.ownerId === owner.id);
                  const countdown = formatTrialCountdown(owner.trialEndsAt, nowMs);
                  return (
                    <tr key={owner.id} className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900">{owner.fullName}</div>
                        <div className="text-xs text-slate-500">
                          {owner.email} · {owner.phone}
                        </div>
                        <div className="text-[11px] text-sky-700 mt-0.5">
                          {ownerStations.map((s) => `${s.name} (${s.commune})`).join(' · ') || 'Aucune station'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <select
                          value={owner.plan}
                          onChange={(e) => onChangeUserPlan(owner.id, e.target.value as PlanId)}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-sky-600"
                        >
                          <option value="free_trial">Gratuit (5j)</option>
                          <option value="starter">Starter (10 000 F)</option>
                          <option value="pro">Pro (25 000 F)</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div
                          className={`text-xs font-semibold ${
                            owner.status === 'active'
                              ? 'text-emerald-700'
                              : owner.status === 'pending_approval'
                                ? 'text-amber-700'
                                : 'text-red-600'
                          }`}
                        >
                          {owner.status === 'active'
                            ? 'Actif'
                            : owner.status === 'pending_approval'
                              ? 'En attente d’activation'
                              : owner.status === 'suspended'
                                ? 'Suspendu'
                                : 'Expiré'}
                        </div>
                        {owner.plan === 'free_trial' && (
                          <div className="font-mono text-[11px] text-slate-500 tabular-nums mt-0.5">
                            {countdown.expired ? 'Expiré' : countdown.label}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {owner.plan === 'free_trial' && (
                            <button
                              type="button"
                              onClick={() => onExtendTrial(owner.id, 5)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <RotateCcw className="h-3 w-3" />
                              +5 jours
                            </button>
                          )}
                          {owner.status !== 'active' ? (
                            <button
                              type="button"
                              onClick={() => onUpdateUserStatus(owner.id, 'active')}
                              className="rounded-md bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                            >
                              Activer le compte
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onUpdateUserStatus(owner.id, 'suspended')}
                              className="rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                            >
                              Suspendre
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: SUPPORT */}
      {tab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 text-xs font-semibold text-slate-600">
              Demandes clients ({supportTickets.length})
            </div>
            <div className="divide-y divide-slate-100">
              {supportTickets.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedSupportId(t.id)}
                  className={`w-full px-4 py-3.5 text-left transition-colors ${
                    selectedTicket?.id === t.id ? 'bg-sky-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <p className="text-sm font-semibold text-slate-900 truncate">{t.subject}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {t.ownerName} · {t.stationName}
                  </p>
                  <p
                    className={`mt-1 text-[11px] font-semibold ${
                      t.status === 'resolved'
                        ? 'text-emerald-700'
                        : t.priority === 'urgent'
                          ? 'text-amber-700'
                          : 'text-sky-700'
                    }`}
                  >
                    {t.status === 'resolved'
                      ? 'Résolu'
                      : t.status === 'in_progress'
                        ? 'En cours'
                        : 'Ouvert'}
                    {t.priority === 'urgent' ? ' · Urgent' : ''}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[380px]">
            {selectedTicket ? (
              <>
                <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900">
                      {selectedTicket.subject}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {selectedTicket.ownerName} · {selectedTicket.stationName}
                    </p>
                  </div>
                  <select
                    value={selectedTicket.status}
                    onChange={(e) =>
                      onUpdateSupportStatus(selectedTicket.id, e.target.value as SupportStatus)
                    }
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold outline-none"
                  >
                    <option value="open">Ouvert</option>
                    <option value="in_progress">En cours</option>
                    <option value="resolved">Résolu</option>
                  </select>
                </div>

                <div className="flex-1 p-5 space-y-3 overflow-y-auto">
                  {selectedTicket.messages.map((m) => {
                    const isAdmin = m.senderRole === 'super_admin';
                    return (
                      <div
                        key={m.id}
                        className={`max-w-[85%] rounded-xl px-4 py-3 text-sm ${
                          isAdmin
                            ? 'ml-auto bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-900'
                        }`}
                      >
                        <p className={`text-[11px] font-semibold mb-1 ${isAdmin ? 'text-sky-300' : 'text-slate-600'}`}>
                          {m.senderName} · {formatTimeShort(m.createdAt)}
                        </p>
                        <p className="leading-relaxed">{m.body}</p>
                      </div>
                    );
                  })}
                </div>

                <form onSubmit={handleSendReply} className="p-4 border-t border-slate-100 flex gap-2">
                  <input
                    type="text"
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder="Répondre au propriétaire de la station..."
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-600"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-800 whitespace-nowrap"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Répondre
                  </button>
                </form>
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
