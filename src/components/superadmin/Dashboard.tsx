import type { ReactNode } from 'react';
import {
  ArrowRight,
  Building2,
  CircleDollarSign,
  Clock,
  LifeBuoy,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import type {
  AuditEntry,
  CashSubscriptionReference,
  PaymentIntent,
  PaymentMethod,
  PlanId,
  Station,
  SubscriptionRequest,
  SupportTicket,
  UserAccount,
  WashTicket,
} from '../../types';
import { PLANS } from '../../constants';
import { formatFCFA, formatDateShort, getPaymentLabel } from '../../utils/format';
import { Badge, Panel, PanelHeader, formatDateTime } from './ui';
import { MonthlyRevenueVolumeChart } from './MonthlyRevenueVolumeChart';
import { EmptyState } from '../QueryState';

type DashboardTab = 'clients' | 'payments' | 'support' | 'audit';

interface Props {
  users: UserAccount[];
  stations: Station[];
  tickets?: WashTicket[];
  requests: SubscriptionRequest[];
  supportTickets: SupportTicket[];
  paymentIntents: PaymentIntent[];
  auditEntries: AuditEntry[];
  cashReferences: CashSubscriptionReference[];
  nowMs: number;
  onNavigate: (tab: DashboardTab) => void;
}

function Kpi({ label, value, detail, icon, tone = 'sky' }: {
  label: string;
  value: string | number;
  detail: string;
  icon: ReactNode;
  tone?: 'sky' | 'emerald' | 'amber' | 'violet';
}) {
  const tones = {
    sky: 'bg-sky-50 text-sky-700',
    emerald: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    violet: 'bg-violet-50 text-violet-700',
  };
  return (
    <Panel className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500">{label}</p>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-slate-900">{value}</p>
          <p className="mt-1 text-[0.6875rem] text-slate-400">{detail}</p>
        </div>
        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${tones[tone]}`}>{icon}</span>
      </div>
    </Panel>
  );
}

export function SuperAdminDashboard({
  users,
  stations,
  tickets = [],
  requests,
  supportTickets,
  paymentIntents,
  auditEntries,
  cashReferences,
  nowMs,
  onNavigate,
}: Props) {
  const owners = users.filter((user) => user.role === 'owner');
  const activeOwners = owners.filter((user) => user.status === 'active');
  const pendingRequests = requests.filter((request) => request.status === 'pending');
  const openSupport = supportTickets.filter((ticket) => ticket.status !== 'resolved');
  const successfulPayments = paymentIntents.filter((intent) => intent.status === 'succeeded');
  const collected = successfulPayments.reduce((sum, intent) => sum + intent.amount, 0);
  const mrr = activeOwners.reduce((sum, user) => sum + PLANS[user.plan].priceMonthly, 0);
  const activeReferences = cashReferences.filter(
    (reference) => !reference.usedAt && !reference.revokedAt && new Date(reference.expiresAt).getTime() > nowMs,
  );
  const stationNames = new Map(stations.map((station) => [station.id, station.name]));
  const recentAudit = [...auditEntries]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 7);
  const recentRequests = [...requests]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5);
  const planIds: PlanId[] = ['free_trial', 'starter', 'pro'];
  const planCounts = planIds.map((plan) => ({
    plan,
    count: owners.filter((owner) => owner.plan === plan).length,
  }));
  const maxPlanCount = Math.max(1, ...planCounts.map((item) => item.count));
  const providerTotals = new Map<PaymentMethod, number>();
  for (const intent of successfulPayments) {
    const method = intent.paymentMethod ?? intent.provider ?? 'cash';
    providerTotals.set(method, (providerTotals.get(method) ?? 0) + intent.amount);
  }
  const providers = [...providerTotals.entries()].sort((a, b) => b[1] - a[1]);

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-sky-700">
            <ShieldCheck className="h-4 w-4" />
            Supervision centrale
          </div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Bonjour, le réseau en un coup d’œil
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {new Date(nowMs).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        </div>
        <Badge tone="emerald">Vue réseau</Badge>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="MRR actifs" value={formatFCFA(mrr)} detail={`${activeOwners.length} propriétaire(s) actif(s)`} icon={<Wallet className="h-5 w-5" />} tone="emerald" />
        <Kpi label="Stations" value={stations.length} detail={`${owners.length} compte(s) owner au total`} icon={<Building2 className="h-5 w-5" />} />
        <Kpi label="Demandes à traiter" value={pendingRequests.length} detail={`${activeReferences.length} référence(s) active(s)`} icon={<Clock className="h-5 w-5" />} tone="amber" />
        <Kpi label="Support ouvert" value={openSupport.length} detail={`${openSupport.filter((ticket) => ticket.priority === 'urgent').length} ticket(s) urgent(s)`} icon={<LifeBuoy className="h-5 w-5" />} tone="violet" />
      </div>

      <MonthlyRevenueVolumeChart
        tickets={tickets}
        stations={stations}
        paymentIntents={paymentIntents}
        requests={requests}
        nowMs={nowMs}
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Panel className="xl:col-span-2">
          <PanelHeader title="Abonnements du réseau" description="Répartition des profils propriétaire par offre." />
          <div className="space-y-5 p-5">
            {planCounts.map(({ plan, count }) => (
              <div key={plan} className="grid grid-cols-[110px_1fr_42px] items-center gap-3">
                <span className="text-xs font-semibold text-slate-600">{PLANS[plan].name}</span>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${plan === 'pro' ? 'bg-violet-500' : plan === 'starter' ? 'bg-sky-500' : 'bg-amber-400'}`}
                    style={{ width: `${Math.max(count ? 8 : 0, (count / maxPlanCount) * 100)}%` }}
                  />
                </div>
                <span className="text-right text-sm font-bold tabular-nums text-slate-800">{count}</span>
              </div>
            ))}
            <div className="flex flex-wrap gap-4 border-t border-slate-100 pt-4 text-xs text-slate-500">
              <span><strong className="text-slate-800">{formatFCFA(collected)}</strong> encaissés via les paiements vérifiés</span>
              <span><strong className="text-slate-800">{successfulPayments.length}</strong> paiement(s) réussi(s)</span>
            </div>
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="Paiements vérifiés" description="Montants par moyen de paiement." />
          <div className="space-y-3 p-5">
            {providers.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">Aucun paiement vérifié pour le moment.</p>
            ) : providers.map(([method, amount]) => (
              <div key={method} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-3">
                <span className="text-xs font-semibold text-slate-600">{getPaymentLabel(method)}</span>
                <span className="text-sm font-bold tabular-nums text-slate-900">{formatFCFA(amount)}</span>
              </div>
            ))}
            <button type="button" onClick={() => onNavigate('payments')} className="inline-flex items-center gap-1.5 pt-2 text-xs font-bold text-sky-700 hover:text-sky-900">
              Voir les paiements <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Panel>
          <PanelHeader
            title="À traiter en priorité"
            description="Demandes et conversations qui attendent votre intervention."
            action={<Badge tone="amber">{pendingRequests.length + openSupport.length} ouvert(s)</Badge>}
          />
          <div className="divide-y divide-slate-100">
            {pendingRequests.slice(0, 4).map((request) => (
              <button key={request.id} type="button" onClick={() => onNavigate('payments')} className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{request.ownerName} · {request.stationName}</p>
                  <p className="mt-1 text-xs text-slate-500">{PLANS[request.currentPlan].name} → {PLANS[request.requestedPlan].name} · {formatFCFA(request.amount)}</p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
            ))}
            {openSupport.slice(0, 4).map((ticket) => (
              <button key={ticket.id} type="button" onClick={() => onNavigate('support')} className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{ticket.subject}</p>
                  <p className="mt-1 text-xs text-slate-500">{ticket.ownerName} · {ticket.priority === 'urgent' ? 'Urgent' : 'Normal'}</p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
            ))}
            {pendingRequests.length === 0 && openSupport.length === 0 && (
              <div className="p-5"><EmptyState title="Tout est à jour" message="Aucune demande ou conversation ouverte." /></div>
            )}
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="Activité récente" description="Derniers événements du journal réseau." action={<button type="button" onClick={() => onNavigate('audit')} className="text-xs font-bold text-sky-700">Tout voir</button>} />
          <div className="divide-y divide-slate-100">
            {recentAudit.length === 0 ? (
              <div className="p-5"><EmptyState title="Aucune activité" message="Les actions sensibles apparaîtront ici." /></div>
            ) : recentAudit.map((entry) => (
              <div key={entry.id} className="px-5 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800">{entry.label || entry.action}</p>
                    <p className="mt-1 truncate text-xs text-slate-500">{entry.actorName} · {entry.stationId ? stationNames.get(entry.stationId) ?? entry.stationId : 'Réseau / abonnement'}</p>
                  </div>
                  <span className="shrink-0 text-[0.6875rem] text-slate-400">{formatDateShort(entry.createdAt)}</span>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <Panel>
        <PanelHeader title="Dernières demandes d’abonnement" description="Suivi des demandes reçues sur la plateforme." />
        <div className="webmaster-table-scroll" tabIndex={0} role="region" aria-label="Dernières demandes d’abonnement">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead><tr className="border-b border-slate-100 bg-slate-50/70 text-[0.625rem] uppercase tracking-wider text-slate-500"><th className="px-5 py-3">Client</th><th className="px-4 py-3">Offre</th><th className="px-4 py-3">Montant</th><th className="px-4 py-3">Statut</th><th className="px-5 py-3">Reçue</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {recentRequests.map((request) => (
                <tr key={request.id} className="hover:bg-slate-50/60">
                  <td className="px-5 py-3"><p className="font-semibold text-slate-800">{request.ownerName}</p><p className="text-xs text-slate-500">{request.stationName}</p></td>
                  <td className="px-4 py-3 text-xs text-slate-600">{PLANS[request.currentPlan].name} → {PLANS[request.requestedPlan].name}</td>
                  <td className="px-4 py-3 font-semibold tabular-nums">{formatFCFA(request.amount)}</td>
                  <td className="px-4 py-3"><Badge tone={request.status === 'approved' ? 'emerald' : request.status === 'rejected' ? 'rose' : 'amber'}>{request.status === 'approved' ? 'Approuvée' : request.status === 'rejected' ? 'Refusée' : 'En attente'}</Badge></td>
                  <td className="px-5 py-3 text-xs text-slate-500">{formatDateTime(request.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {recentRequests.length === 0 && <div className="p-5"><EmptyState title="Aucune demande" message="Les nouvelles demandes apparaîtront ici." /></div>}
        </div>
      </Panel>

      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={() => onNavigate('clients')} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white"><Users className="h-4 w-4" />Gérer les clients</button>
        <button type="button" onClick={() => onNavigate('payments')} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700"><CircleDollarSign className="h-4 w-4" />Ouvrir les paiements</button>
      </div>
    </div>
  );
}
