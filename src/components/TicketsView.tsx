import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Plus, Search, Printer, CheckCircle2, X, Wallet } from 'lucide-react';
import type { Bay, Station, TicketStatus, WashTicket, Washer } from '../types';
import { MOTION_SPRING } from './MotionPrimitives';
import {
  formatFCFA,
  formatTimeShort,
  getPaymentLabel,
  getTicketStatusLabel,
  getVehicleLabel,
} from '../utils/format';

interface Props {
  station: Station;
  tickets: WashTicket[];
  bays: Bay[];
  washers: Washer[];
  onOpenNewTicket: () => void;
  onMarkPaid: (ticketId: string) => void;
  onUpdateStatus: (ticketId: string, status: TicketStatus) => void;
}

export function TicketsView({
  station,
  tickets,
  bays,
  washers,
  onOpenNewTicket,
  onMarkPaid,
  onUpdateStatus,
}: Props) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TicketStatus>('all');
  const [receiptTicket, setReceiptTicket] = useState<WashTicket | null>(null);

  const filtered = [...tickets]
    .filter((t) => (statusFilter === 'all' ? true : t.status === statusFilter))
    .filter((t) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        t.ticketNumber.toLowerCase().includes(q) ||
        t.plateNumber.toLowerCase().includes(q) ||
        t.clientName.toLowerCase().includes(q) ||
        t.clientPhone.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const statusTextColor = (s: TicketStatus) => {
    switch (s) {
      case 'waiting':
        return 'text-amber-700';
      case 'washing':
        return 'text-sky-700';
      case 'drying':
        return 'text-indigo-700';
      case 'ready':
        return 'text-emerald-700';
      case 'completed':
        return 'text-slate-600';
      case 'cancelled':
        return 'text-red-600';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900">
            Tickets de lavage
          </h1>
          <p className="text-sm text-slate-600 tabular-nums">
            {tickets.length} ticket{tickets.length > 1 ? 's' : ''} enregistré{tickets.length > 1 ? 's' : ''}
            {' · '}
            {tickets.filter((t) => !t.paid && t.status !== 'cancelled').length} en attente de paiement
          </p>
        </div>
        <motion.button
          type="button"
          whileHover={{ scale: 1.03, y: -1 }}
          whileTap={{ scale: 0.96 }}
          transition={MOTION_SPRING}
          onClick={onOpenNewTicket}
          className="btn-primary-elevated inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Nouveau ticket
        </motion.button>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          {(
            [
              { id: 'all', label: 'Tous' },
              { id: 'waiting', label: 'Attente' },
              { id: 'washing', label: 'Lavage' },
              { id: 'drying', label: 'Finition' },
              { id: 'completed', label: 'Livrés' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher plaque, client, #ticket..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm outline-none focus:border-sky-600"
          />
        </div>
      </div>

      {/* Mobile-first Ticket Cards */}
      <div className="md:hidden space-y-3">
        {filtered.length === 0 ? (
          <div className="surface-elevated rounded-2xl py-10 px-4 text-center text-sm text-slate-500">
            Aucun ticket trouvé. Créez un nouveau ticket pour commencer.
          </div>
        ) : (
          filtered.map((t) => {
            const bay = bays.find((b) => b.id === t.bayId);
            const wNames = washers
              .filter((w) => t.washerIds.includes(w.id))
              .map((w) => w.fullName.split(' ')[0])
              .join(', ');
            return (
              <div key={t.id} className="surface-elevated rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-sky-700 tabular-nums">
                        {t.ticketNumber}
                      </span>
                      <span className={`text-xs font-bold ${statusTextColor(t.status)}`}>
                        {getTicketStatusLabel(t.status)}
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono text-base font-extrabold text-slate-900 tabular-nums">
                      {t.plateNumber}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {t.clientName} · {getVehicleLabel(t.vehicleType)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-sm font-extrabold text-slate-900 tabular-nums">
                      {formatFCFA(t.price)}
                    </p>
                    <p
                      className={`text-[11px] font-bold ${
                        t.paid ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {t.paid ? 'Payé' : 'Non payé'}
                    </p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      {formatTimeShort(t.createdAt)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs text-slate-600 border-t border-slate-100 pt-2.5">
                  <span className="font-semibold text-slate-800">
                    {t.formulaName} · {getPaymentLabel(t.paymentMethod)}
                  </span>
                  <span className="truncate text-right text-slate-500">
                    {bay ? `Baie ${bay.number}` : 'Attente'}
                    {wNames ? ` · ${wNames}` : ''}
                  </span>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  {!t.paid && t.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => onMarkPaid(t.id)}
                      className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 active:scale-[0.98]"
                    >
                      <Wallet className="h-3.5 w-3.5" />
                      Encaisser
                    </button>
                  )}
                  {t.status !== 'completed' && t.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => onUpdateStatus(t.id, 'completed')}
                      className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 active:scale-[0.98]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Livrer
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setReceiptTicket(t)}
                    aria-label="Voir le reçu"
                    className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 active:scale-[0.98]"
                  >
                    <Printer className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Tickets Table */}
      <div className="hidden md:block surface-elevated rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4 whitespace-nowrap">Ticket</th>
                <th className="py-3 px-4 whitespace-nowrap">Véhicule & client</th>
                <th className="py-3 px-4 whitespace-nowrap">Formule</th>
                <th className="py-3 px-4 whitespace-nowrap">Baie / Laveur</th>
                <th className="py-3 px-4 whitespace-nowrap">Statut</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Montant</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                    Aucun ticket trouvé. Créez un nouveau ticket pour commencer.
                  </td>
                </tr>
              ) : (
                filtered.map((t) => {
                  const bay = bays.find((b) => b.id === t.bayId);
                  const wNames = washers
                    .filter((w) => t.washerIds.includes(w.id))
                    .map((w) => w.fullName.split(' ')[0])
                    .join(', ');
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono text-xs font-bold text-sky-700 tabular-nums">
                          {t.ticketNumber}
                        </div>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          {formatTimeShort(t.createdAt)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                          {t.plateNumber}
                        </div>
                        <div className="text-xs text-slate-500 truncate max-w-[200px]">
                          {t.clientName} · {getVehicleLabel(t.vehicleType)}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-xs font-semibold text-slate-800">{t.formulaName}</div>
                        <div className="text-[11px] text-slate-500">{getPaymentLabel(t.paymentMethod)}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-600">
                        <div>{bay ? `Baie ${bay.number}` : 'File d’attente'}</div>
                        <div className="text-[11px] text-slate-400">{wNames || '—'}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`text-xs font-semibold ${statusTextColor(t.status)}`}>
                          {getTicketStatusLabel(t.status)}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-right">
                        <div className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                          {formatFCFA(t.price)}
                        </div>
                        <div
                          className={`text-[11px] font-medium ${
                            t.paid ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {t.paid ? 'Payé' : 'Non payé'}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {!t.paid && t.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => onMarkPaid(t.id)}
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                            >
                              <Wallet className="h-3 w-3" />
                              Encaisser
                            </button>
                          )}
                          {t.status !== 'completed' && t.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => onUpdateStatus(t.id, 'completed')}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Livrer
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setReceiptTicket(t)}
                            title="Voir / imprimer le reçu"
                            className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Printable Digital Receipt Modal */}
      <AnimatePresence>
        {receiptTicket && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 12 }}
              transition={MOTION_SPRING}
              className="w-full max-w-sm rounded-3xl surface-elevated p-6"
            >
            <div className="flex items-center justify-between mb-4 no-print">
              <span className="text-xs font-semibold text-slate-500">Reçu digital client</span>
              <button
                type="button"
                onClick={() => setReceiptTicket(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-y border-dashed border-slate-300 py-4 space-y-3 text-center">
              <div>
                <h3 className="font-display text-lg font-extrabold text-slate-900">{station.name}</h3>
                <p className="text-xs text-slate-500">
                  {station.commune}, {station.city} · {station.phone}
                </p>
              </div>
              <div className="py-2 bg-slate-50 rounded-lg">
                <p className="font-mono text-xs text-slate-500">TICKET</p>
                <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                  {receiptTicket.ticketNumber}
                </p>
                <p className="font-mono text-sm font-semibold text-sky-700 mt-0.5">
                  {receiptTicket.plateNumber}
                </p>
              </div>
              <div className="space-y-1.5 text-xs text-left px-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Client</span>
                  <span className="font-medium text-slate-900">{receiptTicket.clientName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Véhicule</span>
                  <span className="font-medium text-slate-900">
                    {getVehicleLabel(receiptTicket.vehicleType)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Formule</span>
                  <span className="font-medium text-slate-900">{receiptTicket.formulaName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Paiement</span>
                  <span className="font-medium text-slate-900">
                    {getPaymentLabel(receiptTicket.paymentMethod)} ·{' '}
                    {receiptTicket.paid ? 'Payé' : 'À payer'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Heure</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {formatTimeShort(receiptTicket.createdAt)}
                  </span>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-200 flex justify-between items-baseline px-1">
                <span className="text-xs font-semibold text-slate-700">Total TTC</span>
                <span className="font-display text-xl font-extrabold text-slate-900 tabular-nums">
                  {formatFCFA(receiptTicket.price)}
                </span>
              </div>
            </div>

            <div className="mt-4 flex gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Printer className="h-3.5 w-3.5" />
                Imprimer le ticket
              </button>
              <button
                type="button"
                onClick={() => setReceiptTicket(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Fermer
              </button>
            </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
