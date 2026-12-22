import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Plus, Search, Printer, CheckCircle2, X, Wallet, Trash2, Send, ShieldCheck, Copy, Check } from 'lucide-react';
import type { Bay, PaymentMethod, ReceiptTemplate, Station, TicketStatus, WashTicket, Washer } from '../types';
import { CASH_ONLY_PAYMENTS } from '../constants';
import type { TicketQuery } from '../store/supabaseRepository';
import { MOTION_SPRING } from './MotionPrimitives';
import {
  formatFCFA,
  formatTimeShort,
  getPaymentLabel,
  getTicketStatusLabel,
  getVehicleLabel,
} from '../utils/format';
import { buildReadyMessage, buildReceiptMessage, whatsappLink } from '../utils/p1';
import { resolveStationBranding } from '../lib/branding';
import { TicketReceipt } from './TicketReceipt';
import { ticketNetAmount } from '../lib/p2';
import { QueryBoundary } from './QueryState';

export interface ServerTicketsProps {
  tickets: WashTicket[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  loading: boolean;
  error?: string | null;
  onRetry: () => void;
  onQueryChange: (patch: Partial<TicketQuery>) => void;
  onPageChange: (page: number) => void;
}

interface Props {
  station: Station;
  tickets: WashTicket[];
  bays: Bay[];
  washers: Washer[];
  onOpenNewTicket: () => void;
  onMarkPaid: (ticketId: string) => void;
  onUpdateStatus: (ticketId: string, status: TicketStatus) => void;
  onDeleteTicket: (ticketId: string) => void;
  onAuditTicket?: (ticketId: string) => void;
  server?: ServerTicketsProps;
  canDeleteTickets?: boolean;
  filters?: TicketQuery;
  onFiltersChange?: (patch: Partial<TicketQuery>) => void;
  receiptTicket?: WashTicket | null;
  onReceiptTicketChange?: (ticket: WashTicket | null) => void;
}

export function TicketsView({
  station,
  tickets,
  bays,
  washers,
  onOpenNewTicket,
  onMarkPaid,
  onUpdateStatus,
  onDeleteTicket,
  server,
  canDeleteTickets = true,
  onAuditTicket,
  filters,
  onFiltersChange,
  receiptTicket: controlledReceiptTicket,
  onReceiptTicketChange,
}: Props) {
  const [internalFilters, setInternalFilters] = useState<TicketQuery>({});
  const query = filters ?? internalFilters;
  const search = query.search ?? '';
  const plateFilter = query.plate ?? '';
  const statusFilter = query.status ?? 'all';
  const paymentFilter = query.paymentMethod ?? 'all';
  const fromDate = query.fromDate ?? '';
  const toDate = query.toDate ?? '';
  const updateFilters = (patch: Partial<TicketQuery>) => {
    if (filters === undefined) {
      setInternalFilters((previous) => ({ ...previous, ...patch }));
    }
    if (server) {
      server.onQueryChange(patch);
      return;
    }
    onFiltersChange?.(patch);
  };
  const setSearch = (value: string) => updateFilters({ search: value, page: 1 });
  const setPlateFilter = (value: string) => updateFilters({ plate: value, page: 1 });
  const setStatusFilter = (value: 'all' | TicketStatus) => updateFilters({ status: value, page: 1 });
  const setPaymentFilter = (value: 'all' | PaymentMethod) => updateFilters({ paymentMethod: value, page: 1 });
  const setFromDate = (value: string) => updateFilters({ fromDate: value, page: 1 });
  const setToDate = (value: string) => updateFilters({ toDate: value, page: 1 });
  const [internalReceiptTicket, setInternalReceiptTicket] = useState<WashTicket | null>(null);
  const [receiptTemplatePreview, setReceiptTemplatePreview] = useState<ReceiptTemplate | null>(null);
  const [copiedReceipt, setCopiedReceipt] = useState(false);
  const receiptTicket = controlledReceiptTicket === undefined ? internalReceiptTicket : controlledReceiptTicket;
  const setReceiptTicket = (ticket: WashTicket | null) => {
    setReceiptTemplatePreview(null);
    setCopiedReceipt(false);
    if (controlledReceiptTicket === undefined) setInternalReceiptTicket(ticket);
    onReceiptTicketChange?.(ticket);
  };
  const activeReceiptTemplate: ReceiptTemplate = receiptTemplatePreview ?? resolveStationBranding(station).receiptTemplate ?? 'modern';

  const handleCopyReceipt = async (ticket: WashTicket) => {
    const text = buildReceiptMessage(ticket, station);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedReceipt(true);
      window.setTimeout(() => setCopiedReceipt(false), 2000);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  const filtered = (server ? [...server.tickets] : [...tickets])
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
    .filter(
      (t) =>
        !plateFilter.trim() ||
        t.plateNumber.toLowerCase().includes(plateFilter.trim().toLowerCase())
    )
    .filter((t) => paymentFilter === 'all' || t.paymentMethod === paymentFilter)
    .filter((t) => {
      const day = t.createdAt.slice(0, 10);
      return (!fromDate || day >= fromDate) && (!toDate || day <= toDate);
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const displayedTotal = server?.total ?? tickets.length;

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
            {displayedTotal} ticket{displayedTotal > 1 ? 's' : ''} enregistré{displayedTotal > 1 ? 's' : ''}
            {' · '}
            {(server ? server.tickets : tickets).filter((t) => !t.paid && t.status !== 'cancelled').length} en attente de paiement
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
              onClick={() => {
                setStatusFilter(tab.id);
              }}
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
            onChange={(e) => {
              const value = e.target.value;
              setSearch(value);
            }}
            placeholder="Rechercher plaque, client, #ticket..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm outline-none focus:border-sky-600"
          />
        </div>
      </div>

      {server && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-2xl border border-slate-200 bg-white p-3">
          <label className="text-[0.6875rem] font-semibold text-slate-600">
            Plaque
            <input
              type="text"
              value={plateFilter}
              onChange={(e) => {
                setPlateFilter(e.target.value);
              }}
              placeholder="Ex. 4821 KY"
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-normal outline-none focus:border-sky-600"
            />
          </label>
          <label className="text-[0.6875rem] font-semibold text-slate-600">
            Paiement
            <select
              value={paymentFilter}
              onChange={(e) => {
                const value = e.target.value as 'all' | PaymentMethod;
                setPaymentFilter(value);
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs font-normal outline-none focus:border-sky-600"
            >
              <option value="all">Tous les moyens</option>
              <option value="cash">Espèces</option>
              {!CASH_ONLY_PAYMENTS && (
                <>
                  <option value="wave">Wave</option>
                  <option value="orange_money">Orange Money</option>
                  <option value="mtn_momo">MTN MoMo</option>
                  <option value="moov_money">Moov Money</option>
                </>
              )}
            </select>
          </label>
          <label className="text-[0.6875rem] font-semibold text-slate-600">
            Du
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-xs font-normal outline-none focus:border-sky-600"
            />
          </label>
          <label className="text-[0.6875rem] font-semibold text-slate-600">
            Au
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-xs font-normal outline-none focus:border-sky-600"
            />
          </label>
        </div>
      )}

      {server?.loading && filtered.length > 0 && (
        <p className="text-xs font-medium text-sky-700">Chargement des tickets depuis Supabase…</p>
      )}
      {server?.error && filtered.length > 0 && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {server.error} Le cache local reste disponible hors ligne.
        </p>
      )}

      <QueryBoundary
        data={filtered}
        isLoading={Boolean(server?.loading && filtered.length === 0)}
        error={server?.error && filtered.length === 0 ? server.error : null}
        isEmpty={filtered.length === 0}
        onRetry={server?.onRetry}
        loadingLabel="Chargement des tickets depuis Supabase…"
        emptyTitle="Aucun ticket trouvé"
        emptyMessage="Créez un nouveau ticket pour commencer."
      >
        {() => (
          <>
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
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-sky-50 px-2 py-0.5 font-mono text-[0.6875rem] font-extrabold text-sky-700 tabular-nums border border-sky-200/70">
                        {t.ticketNumber}
                      </span>
                      <span className={`inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[0.6875rem] font-bold ${statusTextColor(t.status)}`}>
                        {getTicketStatusLabel(t.status)}
                      </span>
                    </div>
                    <p className="inline-block rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-sm font-extrabold tracking-wide text-slate-900 tabular-nums">
                      {t.plateNumber}
                    </p>
                    <p className="text-xs text-slate-600 truncate">
                      <span className="font-semibold text-slate-800">{t.clientName}</span> · {getVehicleLabel(t.vehicleType)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-base font-extrabold text-slate-900 tabular-nums">
                      {formatFCFA(ticketNetAmount(t))}
                    </p>
                    {(t.discountAmount ?? 0) > 0 && (
                      <p className="font-mono text-[0.625rem] text-slate-400 line-through tabular-nums">
                        {formatFCFA(t.price)}
                      </p>
                    )}
                    <span
                      className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[0.625rem] font-extrabold ${
                        t.paid
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-amber-200 bg-amber-50 text-amber-800'
                      }`}
                    >
                      {t.paid ? 'Payé' : 'À régler'}
                    </span>
                    <p className="mt-1 text-[0.6875rem] text-slate-400 tabular-nums">
                      {formatTimeShort(t.createdAt)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[0.6875rem]">
                  <div className="min-w-0">
                    <p className="text-[0.625rem] font-medium text-slate-400">Formule &amp; paiement</p>
                    <p className="truncate font-semibold text-slate-800">
                      {t.formulaName} · {getPaymentLabel(t.paymentMethod)}
                    </p>
                  </div>
                  <div className="min-w-0 text-right">
                    <p className="text-[0.625rem] font-medium text-slate-400">Poste / Laveur</p>
                    <p className="truncate font-semibold text-slate-700">
                      {bay ? `Baie ${bay.number}` : 'Attente'}
                      {wNames ? ` · ${wNames}` : ''}
                    </p>
                  </div>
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
                  {onAuditTicket && (
                    <button
                      type="button"
                      onClick={() => onAuditTicket(t.id)}
                      aria-label="Actions et audit du ticket"
                      className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 active:scale-[0.98]"
                    >
                      <ShieldCheck className="h-4 w-4" />
                    </button>
                  )}
                  {canDeleteTickets && !t.paid && t.status !== 'completed' && t.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => onDeleteTicket(t.id)}
                      aria-label="Supprimer le ticket"
                      className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-700 active:scale-[0.98]"
                    >
                      <Trash2 className="h-4 w-4" />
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
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="inline-block rounded-md border border-sky-200/70 bg-sky-50 px-2 py-0.5 font-mono text-xs font-extrabold text-sky-700 tabular-nums">
                          {t.ticketNumber}
                        </span>
                        <div className="mt-1 text-[0.6875rem] text-slate-400 tabular-nums">
                          {formatTimeShort(t.createdAt)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="inline-block rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-extrabold tracking-wide text-slate-900 tabular-nums">
                          {t.plateNumber}
                        </span>
                        <div className="mt-1 text-xs text-slate-500 truncate max-w-[210px]">
                          <span className="font-medium text-slate-700">{t.clientName}</span> · {getVehicleLabel(t.vehicleType)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="text-xs font-semibold text-slate-800">{t.formulaName}</div>
                        <div className="text-[0.6875rem] text-slate-500">{getPaymentLabel(t.paymentMethod)}</div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-xs text-slate-600">
                        <div className="font-medium text-slate-800">{bay ? `Baie ${bay.number}` : 'File d’attente'}</div>
                        <div className="text-[0.6875rem] text-slate-400">{wNames || '—'}</div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className={`inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[0.6875rem] font-bold ${statusTextColor(t.status)}`}>
                          {getTicketStatusLabel(t.status)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-right">
                        <div className="font-mono text-sm font-extrabold text-slate-900 tabular-nums">
                          {formatFCFA(ticketNetAmount(t))}
                        </div>
                        {(t.discountAmount ?? 0) > 0 && (
                          <div className="font-mono text-[0.625rem] text-slate-400 line-through tabular-nums">
                            {formatFCFA(t.price)}
                          </div>
                        )}
                        <span
                          className={`mt-0.5 inline-block rounded-full border px-2 py-0.5 text-[0.625rem] font-bold ${
                            t.paid
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-amber-200 bg-amber-50 text-amber-800'
                          }`}
                        >
                          {t.paid ? 'Payé' : 'À régler'}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {!t.paid && t.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => onMarkPaid(t.id)}
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[0.6875rem] font-semibold text-emerald-800 hover:bg-emerald-100"
                            >
                              <Wallet className="h-3 w-3" />
                              Encaisser
                            </button>
                          )}
                          {t.status !== 'completed' && t.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => onUpdateStatus(t.id, 'completed')}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[0.6875rem] font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Livrer
                            </button>
                          )}
                          {onAuditTicket && (
                            <button
                              type="button"
                              onClick={() => onAuditTicket(t.id)}
                              title="Actions et audit du ticket"
                              className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canDeleteTickets && !t.paid && t.status !== 'completed' && t.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => onDeleteTicket(t.id)}
                              title="Supprimer le ticket"
                              className="rounded-md border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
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
          </>
        )}
      </QueryBoundary>

      {server && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
          <p className="text-xs text-slate-600">
            Page <strong className="font-mono">{server.page}</strong> · {server.total} résultat{server.total > 1 ? 's' : ''}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={server.page <= 1 || server.loading}
              onClick={() => server.onPageChange(Math.max(1, server.page - 1))}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40"
            >
              Précédent
            </button>
            <button
              type="button"
              disabled={!server.hasMore || server.loading}
              onClick={() => server.onPageChange(server.page + 1)}
              className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"
            >
              Suivant
            </button>
          </div>
        </div>
      )}

      {/* Printable Digital Receipt Modal */}
      <AnimatePresence>
        {receiptTicket && (() => {
          const receiptBay = bays.find((b) => b.id === receiptTicket.bayId);
          const receiptWashers = washers
            .filter((w) => receiptTicket.washerIds.includes(w.id))
            .map((w) => w.fullName.split(' ')[0])
            .join(', ');
          return (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4 backdrop-blur-sm"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.94, y: 16 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94, y: 12 }}
                transition={MOTION_SPRING}
                className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-3xl surface-elevated"
              >
                {/* Modal Top Bar */}
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5 no-print">
                  <div>
                    <p className="text-sm font-extrabold text-slate-900">Reçu digital client</p>
                    <p className="text-[0.6875rem] text-slate-500">Ticket {receiptTicket.ticketNumber}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReceiptTicket(null)}
                    aria-label="Fermer le reçu"
                    className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Quick Template Switcher */}
                <div className="flex shrink-0 items-center gap-1 border-b border-slate-100 bg-slate-50/70 px-4 py-2 no-print">
                  {([
                    { id: 'modern', label: 'Moderne' },
                    { id: 'thermal', label: 'Thermique 80mm' },
                    { id: 'elegant', label: 'Premium' },
                  ] as Array<{ id: ReceiptTemplate; label: string }>).map((opt) => {
                    const active = activeReceiptTemplate === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setReceiptTemplatePreview(opt.id)}
                        className={`flex-1 rounded-lg px-2 py-1.5 text-[0.6875rem] font-bold transition-colors ${
                          active
                            ? 'bg-slate-900 text-white shadow-xs'
                            : 'text-slate-600 hover:bg-white hover:text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {/* Scrollable Receipt Canvas */}
                <div className="min-h-0 flex-1 overflow-y-auto bg-slate-100/70 p-4 sm:p-5">
                  <TicketReceipt
                    ticket={receiptTicket}
                    station={station}
                    bayName={receiptBay ? `Baie ${receiptBay.number}` : undefined}
                    washerNames={receiptWashers || undefined}
                    templateOverride={activeReceiptTemplate}
                  />
                </div>

                {/* Action Footer */}
                <div className="shrink-0 space-y-2 border-t border-slate-100 bg-white p-4 no-print">
                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href={whatsappLink(receiptTicket.clientPhone, buildReceiptMessage(receiptTicket, station))}
                      target="_blank" rel="noreferrer"
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Reçu WhatsApp
                    </a>
                    <a
                      href={whatsappLink(receiptTicket.clientPhone, buildReadyMessage(receiptTicket, station))}
                      target="_blank" rel="noreferrer"
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-800 hover:bg-sky-100"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Véhicule prêt
                    </a>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="flex-1 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Imprimer
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyReceipt(receiptTicket)}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {copiedReceipt ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedReceipt ? 'Copié' : 'Copier'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setReceiptTicket(null)}
                      className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Fermer
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
}
