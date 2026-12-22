import { useMemo, useState } from 'react';
import { CreditCard, Search, ShieldCheck, Wallet } from 'lucide-react';
import type { CashSubscriptionReference, PaymentIntent, UserAccount } from '../../types';
import { formatFCFA, getPaymentLabel } from '../../utils/format';
import { EmptyState } from '../QueryState';
import { Badge, Panel, PanelHeader, formatDateTime } from './ui';

interface Props {
  paymentIntents: PaymentIntent[];
  cashReferences: CashSubscriptionReference[];
  users: UserAccount[];
  nowMs: number;
}

const INTENT_STATUS_LABELS = {
  pending: 'En attente',
  succeeded: 'Réussi',
  failed: 'Échec',
  expired: 'Expiré',
} as const;

export function SuperAdminPaymentOverview({ paymentIntents, cashReferences, users, nowMs }: Props) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'all' | PaymentIntent['status']>('all');
  const usersById = useMemo(() => new Map(users.map((user) => [user.id, user])), [users]);
  const filteredIntents = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('fr-FR');
    return paymentIntents
      .filter((intent) => status === 'all' || intent.status === status)
      .filter((intent) => {
        if (!normalized) return true;
        const user = usersById.get(intent.userId);
        return [intent.reference, intent.transactionId ?? '', intent.checkoutSessionId ?? '', user?.fullName ?? '', user?.email ?? '', intent.provider ?? '', intent.paymentMethod ?? '']
          .join(' ')
          .toLocaleLowerCase('fr-FR')
          .includes(normalized);
      })
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }, [paymentIntents, query, status, usersById]);
  const successful = paymentIntents.filter((intent) => intent.status === 'succeeded');
  const collected = successful.reduce((sum, intent) => sum + intent.amount, 0);
  const activeReferences = cashReferences.filter((reference) => !reference.usedAt && !reference.revokedAt && new Date(reference.expiresAt).getTime() > nowMs);

  return (
    <div className="min-w-0 space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Panel className="p-4"><p className="text-xs text-slate-500">Encaissé vérifié</p><p className="mt-2 font-display text-xl font-extrabold text-emerald-700">{formatFCFA(collected)}</p><p className="mt-1 text-[0.6875rem] text-slate-400">{successful.length} paiement(s) réussi(s)</p></Panel>
        <Panel className="p-4"><p className="text-xs text-slate-500">Paiements en attente</p><p className="mt-2 font-display text-xl font-extrabold text-amber-700">{paymentIntents.filter((intent) => intent.status === 'pending').length}</p><p className="mt-1 text-[0.6875rem] text-slate-400">À contrôler avec le provider</p></Panel>
        <Panel className="p-4"><p className="text-xs text-slate-500">Références cash actives</p><p className="mt-2 font-display text-xl font-extrabold text-sky-700">{activeReferences.length}</p><p className="mt-1 text-[0.6875rem] text-slate-400">Usage unique et expirantes</p></Panel>
      </div>

      <Panel className="overflow-hidden">
        <PanelHeader title="Paiements & transactions" description="Historique des intentions de paiement et de leurs statuts." action={<CreditCard className="h-5 w-5 text-sky-700" />} />
        <div className="grid grid-cols-1 gap-3 border-b border-slate-100 p-4 md:grid-cols-[minmax(0,1fr)_200px]">
          <label className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Client, référence, transaction ou provider…" className="min-h-[44px] w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-sky-600" /></label>
          <select value={status} onChange={(event) => setStatus(event.target.value as 'all' | PaymentIntent['status'])} className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm outline-none focus:border-sky-600"><option value="all">Tous les statuts</option>{(Object.keys(INTENT_STATUS_LABELS) as Array<PaymentIntent['status']>).map((value) => <option key={value} value={value}>{INTENT_STATUS_LABELS[value]}</option>)}</select>
        </div>
        <div className="webmaster-table-scroll" tabIndex={0} role="region" aria-label="Paiements et transactions">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead><tr className="border-b border-slate-100 bg-slate-50/70 text-[0.625rem] uppercase tracking-wider text-slate-500"><th className="px-5 py-3">Date</th><th className="px-4 py-3">Client</th><th className="px-4 py-3">Référence</th><th className="px-4 py-3">Moyen</th><th className="px-4 py-3">Montant</th><th className="px-5 py-3">Statut</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {filteredIntents.map((intent) => {
                const user = usersById.get(intent.userId);
                const method = intent.paymentMethod ?? intent.provider;
                return (
                  <tr key={intent.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3 text-xs text-slate-500">{formatDateTime(intent.startedAt)}</td>
                    <td className="px-4 py-3"><p className="font-semibold text-slate-800">{user?.fullName ?? 'Client inconnu'}</p><p className="text-xs text-slate-500">{user?.email ?? intent.userId}</p></td>
                    <td className="px-4 py-3"><code className="text-xs font-semibold text-slate-700">{intent.reference}</code>{intent.transactionId && <p className="mt-1 max-w-[180px] truncate text-[0.625rem] text-slate-400">{intent.transactionId}</p>}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{method ? getPaymentLabel(method) : '—'}</td>
                    <td className="px-4 py-3 font-bold tabular-nums">{formatFCFA(intent.amount)}</td>
                    <td className="px-5 py-3"><Badge tone={intent.status === 'succeeded' ? 'emerald' : intent.status === 'pending' ? 'amber' : 'rose'}>{INTENT_STATUS_LABELS[intent.status]}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filteredIntents.length === 0 && <div className="p-5"><EmptyState title="Aucun paiement trouvé" message="Modifiez la recherche ou le filtre de statut." /></div>}
        </div>
      </Panel>

      <Panel className="overflow-hidden">
        <PanelHeader title="Registre des références cash" description="Consulter les références émises, utilisées, révoquées ou expirées." action={<ShieldCheck className="h-5 w-5 text-emerald-700" />} />
        <div className="divide-y divide-slate-100">
          {cashReferences.length === 0 ? <div className="p-5"><EmptyState title="Aucune référence cash" message="Les références émises depuis les demandes apparaîtront ici." /></div> : [...cashReferences].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)).map((reference) => {
            const user = usersById.get(reference.ownerId);
            const expired = new Date(reference.expiresAt).getTime() <= nowMs;
            const state = reference.revokedAt ? 'Révoquée' : reference.usedAt ? 'Utilisée' : expired ? 'Expirée' : 'Active';
            return (
              <div key={reference.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                <div className="min-w-0 flex-1"><p className="font-mono text-xs font-bold text-slate-900">{reference.id}</p><p className="mt-1 text-xs text-slate-500">{user?.fullName ?? reference.ownerId} · {formatFCFA(reference.amount)} · expire le {formatDateTime(reference.expiresAt)} · {reference.deliveryStatus === 'communicated' ? 'transmission provider confirmée' : 'transmission provider à confirmer'}</p></div>
                <Badge tone={state === 'Active' ? 'emerald' : state === 'Utilisée' ? 'sky' : 'rose'}>{state}</Badge>
              </div>
            );
          })}
        </div>
        <div className="flex items-center gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3 text-[0.6875rem] text-slate-500"><Wallet className="h-3.5 w-3.5" />L’émission et la révocation restent disponibles dans l’onglet Demandes d’abonnement.</div>
      </Panel>
    </div>
  );
}
