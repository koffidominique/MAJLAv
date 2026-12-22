import { useEffect, useState, type FormEvent } from 'react';
import {
  ShieldCheck,
  XCircle,
  Clock,
  Building2,
  LifeBuoy,
  Send,
  Users,
  Wallet,
  RotateCcw,
  KeyRound,
  MessageSquareText,
} from 'lucide-react';
import type {
  AccountStatus,
  AuditEntry,
  CashSubscriptionReference,
  CashReferenceTransmissionChannel,
  Station,
  SubscriptionMessage,
  SubscriptionRequest,
  SupportStatus,
  SupportTicket,
  UserAccount,
} from '../types';
import { PLANS } from '../constants';
import { AuditLogView } from './AuditLogView';
import { WebmasterPasswordSettings } from './WebmasterPasswordSettings';
import {
  formatDateShort,
  formatFCFA,
  formatTimeShort,
  formatTrialCountdown,
  getPaymentLabel,
} from '../utils/format';
import { isCashSubscriptionRequest } from '../lib/cashSubscriptionUtils';

export type SuperAdminTab = 'requests' | 'accounts' | 'support' | 'audit' | 'password';

export interface SuperAdminViewProps {
  initialTab?: SuperAdminTab;
  embedded?: boolean;
  users: UserAccount[];
  stations: Station[];
  requests: SubscriptionRequest[];
  supportTickets: SupportTicket[];
  nowMs: number;
  auditEntries?: AuditEntry[];
  currentUser?: UserAccount;
  cashOnly?: boolean;
  onRejectRequest: (requestId: string, note: string) => Promise<void>;
  onIssueReference: (requestId: string, note: string) => Promise<void>;
  onTransmitReference: (requestId: string, channel: CashReferenceTransmissionChannel) => Promise<void>;
  onRevokeReference: (referenceId: string) => Promise<void>;
  onUpdatePassword: (password: string) => Promise<{ ok: boolean; error?: string }>;
  messages?: SubscriptionMessage[];
  cashReferences?: CashSubscriptionReference[];
  onUpdateUserStatus: (userId: string, status: AccountStatus) => void;
  onExtendTrial: (userId: string, days: number) => void;
  onReplySupport: (ticketId: string, body: string) => void;
  onUpdateSupportStatus: (ticketId: string, status: SupportStatus) => void;
}

export function SuperAdminView({
  initialTab = 'requests',
  embedded = false,
  users,
  stations,
  requests,
  supportTickets,
  nowMs,
  auditEntries = [],
  currentUser,
  cashOnly = false,
  onRejectRequest,
  onIssueReference,
  onTransmitReference,
  onRevokeReference,
  onUpdatePassword,
  messages = [],
  cashReferences = [],
  onUpdateUserStatus,
  onExtendTrial,
  onReplySupport,
  onUpdateSupportStatus,
}: SuperAdminViewProps) {
  const [tab, setTab] = useState<SuperAdminTab>(initialTab);
  useEffect(() => setTab(initialTab), [initialTab]);
  const [adminNote, setAdminNote] = useState<Record<string, string>>({});
  const [selectedSupportId, setSelectedSupportId] = useState(supportTickets[0]?.id ?? '');
  const [replyBody, setReplyBody] = useState('');
  const [issuingRequestId, setIssuingRequestId] = useState<string | null>(null);
  const [revokingReferenceId, setRevokingReferenceId] = useState<string | null>(null);
  const [transmittingRequestId, setTransmittingRequestId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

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

  const handleIssueReference = async (requestId: string) => {
    setIssuingRequestId(requestId);
    setActionError('');
    try {
      await onIssueReference(requestId, adminNote[requestId] ?? '');
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'La référence n’a pas pu être émise.');
    } finally {
      setIssuingRequestId(null);
    }
  };

  const handleRevoke = async (reference: CashSubscriptionReference) => {
    setRevokingReferenceId(reference.id);
    setActionError('');
    try {
      await onRevokeReference(reference.id);
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'La référence n’a pas pu être révoquée.');
    } finally {
      setRevokingReferenceId(null);
    }
  };

  const handleReject = async (requestId: string) => {
    setActionError('');
    try {
      await onRejectRequest(requestId, adminNote[requestId] ?? 'Référence de paiement introuvable.');
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'La demande n’a pas pu être refusée.');
    }
  };

  const handleTransmit = async (requestId: string, channel: CashReferenceTransmissionChannel) => {
    setTransmittingRequestId(requestId);
    setActionError('');
    try {
      await onTransmitReference(requestId, channel);
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'La transmission n’a pas pu être confirmée.');
    } finally {
      setTransmittingRequestId(null);
    }
  };

  return (
    <div className="min-w-0 space-y-6">
      <div hidden={embedded} className="flex flex-wrap items-end justify-between gap-4">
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
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'audit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Journal d’audit ({auditEntries.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('password')}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'password' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Mot de passe
          </button>
        </div>
      </div>

      {actionError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{actionError}</p>}

      {/* KPI Row */}
      <section hidden={embedded} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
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
                requests.map((req) => {
                  const isCash = isCashSubscriptionRequest(req);
                  const owner = users.find((user) => user.id === req.userId);
                  const ownerStations = stations.filter((station) => station.ownerId === req.userId);
                  const requestMessages = messages.filter((message) => message.requestId === req.id);
                  const activeReference = cashReferences.find((reference) =>
                    reference.requestId === req.id
                    && !reference.usedAt && !reference.revokedAt && !reference.expiredAt
                    && new Date(reference.expiresAt).getTime() > nowMs
                  );
                  const latestReference = cashReferences.find((reference) => reference.requestId === req.id);
                  const referenceExpiry = activeReference?.expiresAt ?? latestReference?.expiresAt;
                  const referenceExpired = Boolean(latestReference && !activeReference
                    && (latestReference.expiredAt || new Date(latestReference.expiresAt).getTime() <= nowMs));
                  const hasConsumedReference = cashReferences.some((reference) =>
                    reference.requestId === req.id && Boolean(reference.usedAt)
                  );
                  const canIssue = isCash && req.status === 'pending' && !activeReference && !hasConsumedReference;
                  return (
                    <div key={req.id} className="p-5 space-y-4">
                      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-sm font-bold text-slate-900">{req.ownerName}</span>
                            <span className="text-slate-300" aria-hidden="true">·</span>
                            <span className="text-xs text-slate-600">{req.stationName} ({req.city})</span>
                            {isCash && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[0.625rem] font-bold text-emerald-700">Espèces</span>}
                          </div>
                          <p className="text-xs text-slate-600">
                            {PLANS[req.currentPlan].name} →{' '}
                            <span className="font-semibold text-sky-700">{PLANS[req.requestedPlan].name}</span>
                            {' · '}<span className="font-mono font-bold tabular-nums">{formatFCFA(req.amount)}</span>
                            {' · '}{getPaymentLabel(req.paymentMethod)} · Réf.{' '}
                            <span className="font-mono font-semibold">{req.paymentReference}</span>
                          </p>
                          <p className="text-[0.6875rem] text-slate-400">
                            {req.phone} · Reçue le {formatDateShort(req.createdAt)} à {formatTimeShort(req.createdAt)}
                          </p>
                          <div className="pt-1 text-[0.6875rem] leading-relaxed text-slate-500">
                            <p>Owner ID : <code className="text-slate-700">{req.userId}</code></p>
                            <p>E-mail : {owner?.email ?? 'non disponible'} · Ville : {owner?.city ?? req.city}</p>
                            <p>Stations : {ownerStations.map((station) => `${station.name} [${station.id}]`).join(' · ') || req.stationName}</p>
                            <p>Demande ID : <code>{req.id}</code>{req.localId ? ` · ID local : ${req.localId}` : ''}</p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {req.status === 'pending' ? (
                            <>
                              <input
                                type="text"
                                value={adminNote[req.id] ?? ''}
                                onChange={(e) => setAdminNote((prev) => ({ ...prev, [req.id]: e.target.value }))}
                                placeholder="Note (optionnel)..."
                                className="rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-sky-600"
                              />
                              {isCash && (
                                <button
                                  type="button"
                                  disabled={!canIssue || issuingRequestId === req.id}
                                  onClick={() => void handleIssueReference(req.id)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                                >
                                  <KeyRound className="h-3.5 w-3.5" />
                                  {issuingRequestId === req.id
                                    ? 'Émission…'
                                    : activeReference
                                      ? 'Référence émise'
                                      : 'Confirmer l’encaissement & émettre'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleReject(req.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Refuser
                              </button>
                            </>
                          ) : (
                            <span className={`text-xs font-semibold ${req.status === 'approved' ? 'text-emerald-700' : 'text-red-600'}`}>
                              {req.status === 'approved' ? (isCash ? 'Activé après référence' : 'Activé & validé') : 'Refusé'}
                            </span>
                          )}
                        </div>
                      </div>

                      {isCash && requestMessages.some((message) => message.kind === 'cash_subscription_request') && (
                        <details className="rounded-xl border border-sky-100 bg-sky-50/60 p-3 text-xs">
                          <summary className="cursor-pointer font-bold text-sky-800">
                            <MessageSquareText className="mr-1 inline h-4 w-4" />
                            Message technique de la demande · chat privé Owner ↔ Super admin dans Support
                          </summary>
                          <div className="mt-2 space-y-2">
                            {requestMessages.filter((message) => message.kind === 'cash_subscription_request').map((message) => (
                              <p key={message.id} className="whitespace-pre-wrap leading-relaxed text-slate-700">{message.body}</p>
                            ))}
                          </div>
                        </details>
                      )}

                      {isCash && latestReference && (
                        <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                          <div>
                            <p className="text-xs font-bold text-emerald-900">Référence protégée · métadonnées uniquement</p>
                            <p className="mt-1 font-mono text-[0.6875rem] text-emerald-800">{latestReference.id}</p>
                            <p className="mt-1 text-[0.6875rem] text-emerald-700">
                              {latestReference.revokedAt
                                ? 'Cette référence a été révoquée ; vous pouvez en émettre une nouvelle.'
                                : latestReference.usedAt
                                  ? 'Cette référence a déjà été utilisée.'
                                  : referenceExpired
                                    ? 'Cette référence a expiré ; vous pouvez en émettre une nouvelle.'
                                    : referenceExpiry
                                      ? `Valable jusqu’au ${new Date(referenceExpiry).toLocaleString('fr-FR')}. À usage unique. Le code n’est jamais affiché ici.`
                                      : 'Le code est conservé côté serveur. Le plan reste en attente de la saisie Owner.'}
                            </p>
                            {latestReference.deliveryStatus && (
                              <p className="mt-1 text-[0.6875rem] font-semibold text-emerald-800">
                                Transmission provider : {latestReference.deliveryStatus === 'communicated'
                                  ? `confirmée (${latestReference.transmissionChannel ?? 'canal serveur'})`
                                  : latestReference.deliveryStatus === 'not_transmitted'
                                    ? 'non transmise'
                                    : 'SMS, WhatsApp ou e-mail à confirmer'}
                              </p>
                            )}
                          </div>
                          {activeReference && activeReference.deliveryStatus !== 'communicated' && (
                            <div className="flex flex-wrap gap-2 border-t border-emerald-200 pt-3">
                              {(['sms', 'whatsapp', 'email'] as const).map((channel) => (
                                <button
                                  key={channel}
                                  type="button"
                                  disabled={transmittingRequestId === req.id}
                                  onClick={() => void handleTransmit(req.id, channel)}
                                  className="rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-emerald-800 disabled:opacity-50"
                                >
                                  {transmittingRequestId === req.id ? 'Transmission…' : `Transmettre par ${channel} (provider configuré)`}
                                </button>
                              ))}
                            </div>
                          )}
                          {activeReference && (
                            <button
                              type="button"
                              disabled={revokingReferenceId === activeReference.id}
                              onClick={() => void handleRevoke(activeReference)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              {revokingReferenceId === activeReference.id ? 'Révocation…' : 'Révoquer'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CLIENT ACCOUNTS */}
      {tab === 'accounts' && (
        <div className="min-w-0 bg-white border border-slate-200 rounded-xl overflow-hidden">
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
                    <p className="text-[0.6875rem] font-medium text-sky-700 mt-1">
                      {ownerStations.map((s) => `${s.name} (${s.commune})`).join(' · ') || 'Aucune station'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="flex-1 min-h-[40px] inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">{PLANS[owner.plan].name} · {cashOnly ? 'validation par référence' : 'activation Wave/Mobile Money'}</span>
                    {owner.plan === 'free_trial' && (
                      <span className="font-mono text-[0.6875rem] text-slate-500 tabular-nums shrink-0">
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

          <div className="webmaster-table-scroll hidden md:block" tabIndex={0} role="region" aria-label="Gestion des comptes clients">
            <table className="w-full min-w-[850px] text-left border-collapse">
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
                        <div className="text-[0.6875rem] text-sky-700 mt-0.5">
                          {ownerStations.map((s) => `${s.name} (${s.commune})`).join(' · ') || 'Aucune station'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="text-xs font-semibold text-slate-700">{PLANS[owner.plan].name} · {cashOnly ? 'validation par référence' : 'activation Wave/Mobile Money'}</span>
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
                          <div className="font-mono text-[0.6875rem] text-slate-500 tabular-nums mt-0.5">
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
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[0.6875rem] font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <RotateCcw className="h-3 w-3" />
                              +5 jours
                            </button>
                          )}
                          {owner.status !== 'active' ? (
                            <button
                              type="button"
                              onClick={() => onUpdateUserStatus(owner.id, 'active')}
                              className="rounded-md bg-emerald-600 px-3 py-1.5 text-[0.6875rem] font-semibold text-white hover:bg-emerald-700"
                            >
                              Activer le compte
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onUpdateUserStatus(owner.id, 'suspended')}
                              className="rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-[0.6875rem] font-semibold text-red-700 hover:bg-red-100"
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

      {/* GLOBAL AUDIT LOG: webmaster only */}
      {tab === 'audit' && currentUser && (
        <AuditLogView entries={auditEntries} stations={stations} currentUser={currentUser} />
      )}
      {tab === 'audit' && !currentUser && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Session administrateur requise pour ouvrir le journal.</div>
      )}

      {tab === 'password' && (
        <WebmasterPasswordSettings onUpdatePassword={onUpdatePassword} />
      )}

      {/* TAB 4: SUPPORT */}
      {tab === 'support' && (
        <div className="grid min-w-0 grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="min-w-0 lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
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
                  {t.subscriptionRequestId && (
                    <p className="mt-1 text-[0.6875rem] font-semibold text-sky-700">Chat cash privé · Owner ↔ Super admin</p>
                  )}
                  <p
                    className={`mt-1 text-[0.6875rem] font-semibold ${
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

          <div className="min-w-0 lg:col-span-8 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[380px]">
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
                    {selectedTicket.subscriptionRequestId && (
                      <p className="mt-1 text-[0.6875rem] font-semibold text-sky-700">Chat privé Owner ↔ Super admin · demande cash liée</p>
                    )}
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
                        <p className={`text-[0.6875rem] font-semibold mb-1 ${isAdmin ? 'text-sky-300' : 'text-slate-600'}`}>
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
                    placeholder={selectedTicket.subscriptionRequestId ? 'Réponse dans le chat privé...' : 'Répondre au propriétaire de la station...'}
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
