import { useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Search, SlidersHorizontal, Printer, CheckCircle2, Wallet, Trash2, ShieldCheck, CarFront } from 'lucide-react';
import type { Bay, PaymentMethod, Station, StationBranding, TicketStatus, WashTicket, Washer } from '../types';
import { CASH_ONLY_PAYMENTS } from '../constants';
import type { TicketQuery } from '../store/supabaseRepository';
import {
  formatFCFA,
  formatTimeShort,
  getPaymentLabel,
  getTicketStatusLabel,
  getVehicleLabel,
} from '../utils/format';
import { ReceiptPrintPreviewModal } from './ReceiptPrintPreviewModal';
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
  canEditBranding?: boolean;
  onUpdateBranding?: (
    stationId: string,
    branding: StationBranding
  ) => Promise<{ ok: boolean; error?: string } | void> | { ok: boolean; error?: string } | void;
}

export function TicketsView({
  station,
  tickets,
  bays,
  washers,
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
  canEditBranding = false,
  onUpdateBranding,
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
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [bayFilter, setBayFilter] = useState<string>('all');
  const activeAdvancedCount = [plateFilter.trim(), paymentFilter !== 'all' ? paymentFilter : '', fromDate, toDate].filter(Boolean).length;
  const receiptTicket = controlledReceiptTicket === undefined ? internalReceiptTicket : controlledReceiptTicket;
  const setReceiptTicket = (ticket: WashTicket | null) => {
    if (controlledReceiptTicket === undefined) setInternalReceiptTicket(ticket);
    onReceiptTicketChange?.(ticket);
  };

  const sourceTickets = server ? server.tickets : tickets;
  const activeCountByBay = new Map<string, number>();
  let unassignedActiveCount = 0;
  for (const ticket of sourceTickets) {
    const isInProgress = ticket.status === 'washing' || ticket.status === 'drying' || ticket.status === 'ready';
    if (ticket.bayId && isInProgress) {
      activeCountByBay.set(ticket.bayId, (activeCountByBay.get(ticket.bayId) ?? 0) + 1);
    } else if (!ticket.bayId && ticket.status === 'waiting') {
      unassignedActiveCount += 1;
    }
  }

  const filtered = [...sourceTickets]
    .filter((t) => (statusFilter === 'all' ? true : t.status === statusFilter))
    .filter((t) => {
      if (bayFilter === 'all') return true;
      if (bayFilter === 'unassigned') return !t.bayId;
      return t.bayId === bayFilter;
    })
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

        <div className="flex w-full sm:w-auto items-center gap-2">
          <div className="relative flex-1 sm:w-72">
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
          {server && (
            <button
              type="button"
              aria-expanded={showAdvancedFilters}
              onClick={() => setShowAdvancedFilters((prev) => !prev)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                showAdvancedFilters || activeAdvancedCount > 0
                  ? 'border-sky-300 bg-sky-50 text-sky-800'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filtres</span>
              {activeAdvancedCount > 0 && (
                <span className="rounded-full bg-sky-700 px-1.5 py-0.5 text-[0.625rem] font-bold text-white">
                  {activeAdvancedCount}
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Quick bay filter bar */}
      {bays.length > 0 && (
        <div
          role="group"
          aria-label="Filtrer par baie de lavage"
          className="flex items-center gap-2 overflow-x-auto pb-1"
        >
          <span className="inline-flex shrink-0 items-center gap-1 text-[0.6875rem] font-semibold uppercase tracking-wide text-slate-500">
            <CarFront className="h-3.5 w-3.5" />
            Baie :
          </span>
          <button
            type="button"
            aria-pressed={bayFilter === 'all'}
            onClick={() => setBayFilter('all')}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              bayFilter === 'all'
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Toutes
          </button>
          {bays.map((bay) => {
            const activeCount = activeCountByBay.get(bay.id) ?? 0;
            const selected = bayFilter === bay.id;
            const hasVehicle = activeCount > 0 || bay.status === 'occupied' || bay.status === 'drying';
            return (
              <button
                key={bay.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setBayFilter(selected ? 'all' : bay.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  selected
                    ? 'border-sky-700 bg-sky-700 text-white'
                    : hasVehicle
                      ? 'border-sky-200 bg-sky-50 text-sky-900 hover:bg-sky-100'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    selected
                      ? 'bg-white'
                      : hasVehicle
                        ? 'bg-sky-500'
                        : bay.status === 'maintenance'
                          ? 'bg-slate-400'
                          : 'bg-emerald-500'
                  }`}
                />
                <span>{bay.name}</span>
                {activeCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[0.625rem] font-bold leading-none tabular-nums ${
                      selected ? 'bg-white/20 text-white' : 'bg-sky-200/80 text-sky-950'
                    }`}
                  >
                    {activeCount}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={bayFilter === 'unassigned'}
            onClick={() => setBayFilter(bayFilter === 'unassigned' ? 'all' : 'unassigned')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              bayFilter === 'unassigned'
                ? 'border-amber-600 bg-amber-600 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <span>Sans baie</span>
            {unassignedActiveCount > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[0.625rem] font-bold leading-none tabular-nums ${
                  bayFilter === 'unassigned' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
                }`}
              >
                {unassignedActiveCount}
              </span>
            )}
          </button>
        </div>
      )}

      {server && showAdvancedFilters && (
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
        <p className="text-xs font-medium text-sky-700">Chargement des tickets…</p>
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
        loadingLabel="Chargement des tickets…"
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
                      <span className="font-semibold text-slate-800">{t.clientName}</span> · {getVehicleLabel(t.vehicleType, station.pricing?.vehicleCategories)}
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
                          <span className="font-medium text-slate-700">{t.clientName}</span> · {getVehicleLabel(t.vehicleType, station.pricing?.vehicleCategories)}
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

      {/* Dedicated Printable Digital Receipt Preview Studio */}
      <AnimatePresence>
        {receiptTicket && (() => {
          const receiptBay = bays.find((b) => b.id === receiptTicket.bayId);
          const receiptWashers = washers
            .filter((w) => receiptTicket.washerIds.includes(w.id))
            .map((w) => w.fullName.split(' ')[0])
            .join(', ');
          return (
            <ReceiptPrintPreviewModal
              key={receiptTicket.id}
              ticket={receiptTicket}
              station={station}
              bayName={receiptBay ? `Baie ${receiptBay.number}` : undefined}
              washerNames={receiptWashers || undefined}
              canEditBranding={canEditBranding && Boolean(onUpdateBranding)}
              onSaveBranding={onUpdateBranding}
              onClose={() => setReceiptTicket(null)}
            />
          );
        })()}
      </AnimatePresence>
    </div>
  );
}
