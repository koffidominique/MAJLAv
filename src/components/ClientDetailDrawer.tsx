import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Building2, CarFront, Gift, MessageCircle, Phone, ReceiptText, X } from 'lucide-react';
import type { Bay, FleetClient, Station, WashTicket, Washer } from '../types';
import { formatFCFA } from '../utils/format';
import { clientHistoryRevenue, normalizeClientKey, ticketsForClient } from '../utils/clients';
import { whatsappLink } from '../utils/p1';
import { getPaymentLabel } from '../utils/format';
import { netTicketAmount } from '../utils/reports';

interface Props {
  client: FleetClient | null;
  clients: FleetClient[];
  tickets: WashTicket[];
  station: Station;
  bays?: Bay[];
  washers?: Washer[];
  onClose: () => void;
}

const STATUS_LABELS: Record<WashTicket['status'], string> = {
  waiting: 'En attente',
  washing: 'En lavage',
  drying: 'Séchage',
  ready: 'Prêt',
  completed: 'Terminé',
  cancelled: 'Annulé',
};

export function ClientDetailDrawer({
  client,
  clients,
  tickets,
  station,
  bays = [],
  washers = [],
  onClose,
}: Props) {
  useEffect(() => {
    if (!client) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [client, onClose]);

  if (!client) return null;
  const history = ticketsForClient(client, clients, tickets);
  const historyRevenue = clientHistoryRevenue(history);
  const companyKey = client.company?.trim() ? normalizeClientKey(client.company) : '';
  const companyClients = companyKey
    ? clients.filter((item) =>
        item.stationId === client.stationId && normalizeClientKey(item.company ?? '') === companyKey
      )
    : [client];
  const totalWashes = companyClients.reduce((sum, item) => sum + item.washesCount, 0);
  const totalSpent = companyClients.reduce((sum, item) => sum + item.totalSpent, 0);
  const totalRedeemed = companyClients.reduce((sum, item) => sum + (item.freeWashesRedeemed ?? 0), 0);
  const threshold = client.freeWashThreshold || 10;
  const canRedeem = client.washesCount >= threshold;
  const message = [
    `Bonjour ${client.name},`,
    `Voici votre fiche LavePro CI · ${station.name}.`,
    `Plaque : ${client.plateNumber}${companyKey ? ` · ${client.company}` : ''}`,
    `Lavages : ${totalWashes} · Bons gratuits utilisés : ${totalRedeemed}.`,
    `Montant cumulé des tickets payés : ${formatFCFA(historyRevenue)}.`,
  ].join('\n');

  return (
    <AnimatePresence>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm" onClick={onClose}>
        <motion.aside
          initial={{ x: 80, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 60, opacity: 0 }}
          onClick={(event) => event.stopPropagation()}
          className="ml-auto flex h-full w-full max-w-2xl flex-col overflow-y-auto bg-slate-50 shadow-2xl"
          aria-label={`Fiche client ${client.plateNumber}`}
        >
          <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-200 bg-white p-5">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-sky-700"><CarFront className="h-4 w-4" />Fiche client & historique</div>
              <h2 className="mt-2 font-display text-2xl font-extrabold text-slate-900">{client.plateNumber}</h2>
              <p className="mt-1 text-sm font-semibold text-slate-700">{client.name}{companyKey ? ` · ${client.company}` : ''}</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Fermer la fiche client" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
          </div>

          <div className="space-y-5 p-5">
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Metric label="Lavages fidélité" value={String(totalWashes)} />
              <Metric label="Montant cumulé" value={formatFCFA(historyRevenue)} />
              <Metric label="Bons utilisés" value={String(totalRedeemed)} />
              <Metric label="Total fidélité" value={formatFCFA(totalSpent)} />
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><h3 className="text-sm font-bold text-slate-900">Progression fidélité</h3><p className="mt-1 text-xs text-slate-500">{client.washesCount} / {threshold} lavages · {Math.max(0, threshold - client.washesCount)} avant le prochain bon</p></div>
                <Gift className={`h-6 w-6 ${canRedeem ? 'text-amber-600' : 'text-slate-300'}`} />
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-sky-600" style={{ width: `${Math.min(100, (client.washesCount / threshold) * 100)}%` }} /></div>
              {companyKey && <div className="mt-3 flex flex-wrap gap-2">{companyClients.map((item) => <span key={item.id} className="rounded-lg bg-slate-100 px-2 py-1 font-mono text-[0.625rem] font-bold text-slate-600">{item.plateNumber}</span>)}</div>}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-bold text-slate-900">Contact</h3>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5"><Phone className="h-4 w-4" />{client.phone || 'Téléphone non renseigné'}</span>
                {companyKey && <span className="inline-flex items-center gap-1.5"><Building2 className="h-4 w-4" />{client.company}</span>}
              </div>
              {client.phone ? <a href={whatsappLink(client.phone, message)} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white"><MessageCircle className="h-4 w-4" />Contacter sur WhatsApp</a> : <p className="mt-3 text-xs text-amber-700">Ajoutez un téléphone à la fiche pour activer le contact WhatsApp.</p>}
            </section>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-100 p-4"><div><h3 className="text-sm font-bold text-slate-900">Historique complet des lavages</h3><p className="mt-1 text-[0.6875rem] text-slate-500">{history.length} ticket(s){companyKey ? ' · plaque et entreprise' : ' · plaque'}</p></div><ReceiptText className="h-5 w-5 text-slate-400" /></div>
              {history.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">Aucun ticket rattaché à cette plaque ou entreprise.</p> : (
                <div className="divide-y divide-slate-100">
                  {history.map((ticket) => {
                    const bay = bays.find((item) => item.id === ticket.bayId);
                    const assignedWashers = washers.filter((washer) => ticket.washerIds.includes(washer.id)).map((washer) => washer.fullName).join(', ');
                    return <article key={ticket.id} className="p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-sm font-bold text-slate-900">{ticket.ticketNumber} · {ticket.formulaName}</p><p className="mt-1 text-[0.6875rem] text-slate-500">{new Date(ticket.completedAt || ticket.createdAt).toLocaleString('fr-FR')}{bay ? ` · ${bay.name}` : ''}{assignedWashers ? ` · ${assignedWashers}` : ''}</p></div><span className={`rounded-full px-2.5 py-1 text-[0.625rem] font-bold ${ticket.status === 'cancelled' ? 'bg-red-50 text-red-700' : ticket.status === 'completed' ? 'bg-emerald-50 text-emerald-700' : 'bg-sky-50 text-sky-700'}`}>{STATUS_LABELS[ticket.status]}</span></div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs"><span className="text-slate-500">{getPaymentLabel(ticket.paymentMethod)} · {ticket.paid ? 'payé' : 'non payé'}</span><span className="font-mono font-bold text-slate-900">{formatFCFA(netTicketAmount(ticket))}</span></div>
                    </article>;
                  })}
                </div>
              )}
            </section>
            <p className="text-[0.6875rem] leading-relaxed text-slate-500">Le montant cumulé est recalculé depuis les tickets payés et non annulés. Le total fidélité enregistré reste affiché séparément pour faciliter le contrôle des écarts.</p>
          </div>
        </motion.aside>
      </motion.div>
    </AnimatePresence>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-3"><p className="text-[0.625rem] font-bold uppercase tracking-wide text-slate-400">{label}</p><p className="mt-2 text-sm font-extrabold text-slate-900">{value}</p></div>;
}

/** View alias for integrations that prefer a full-page client detail component. */
export const ClientDetailView = ClientDetailDrawer;
