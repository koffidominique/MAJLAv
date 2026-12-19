import { useState } from 'react';
import { Ban, Pencil, Percent, X } from 'lucide-react';
import type { WashTicket } from '../types';
import { formatFCFA } from '../utils/format';
import { ticketNetAmount } from '../lib/p2';

interface Props {
  ticket: WashTicket;
  onClose: () => void;
  onCancel: (reason: string) => void;
  onPriceChange: (price: number) => void;
  onDiscount: (amount: number, reason: string) => void;
}

export function TicketAuditModal({ ticket, onClose, onCancel, onPriceChange, onDiscount }: Props) {
  const [reason, setReason] = useState('');
  const [price, setPrice] = useState(String(ticket.price));
  const [discount, setDiscount] = useState('0');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-lg rounded-3xl bg-white p-5 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4"><div><h2 className="font-display text-xl font-extrabold text-slate-900">Actions du ticket</h2><p className="mt-1 text-xs text-slate-500">{ticket.ticketNumber} · {ticket.plateNumber} · {formatFCFA(ticket.price)}</p></div><button type="button" onClick={onClose} aria-label="Fermer" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button></div>
        <div className="mt-4 grid gap-4">
          <section className="rounded-2xl border border-slate-200 p-4"><div className="flex items-center gap-2"><Pencil className="h-4 w-4 text-sky-700" /><h3 className="text-sm font-bold text-slate-800">Modifier le prix</h3></div><div className="mt-3 flex gap-2"><input type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm" /><button type="button" onClick={() => { const value = Number(price); if (Number.isFinite(value) && value >= 0) { onPriceChange(value); onClose(); } }} className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white">Enregistrer</button></div><p className="mt-2 text-[11px] text-slate-400">La modification sera tracée dans le journal d’audit.</p></section>
          <section className="rounded-2xl border border-slate-200 p-4"><div className="flex items-center gap-2"><Percent className="h-4 w-4 text-indigo-700" /><h3 className="text-sm font-bold text-slate-800">Appliquer une remise</h3></div><div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><input type="number" min="0" max={ticket.price} value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="Montant FCFA" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" /><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motif de la remise" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" /><button type="button" onClick={() => { const amount = Number(discount); if (Number.isFinite(amount) && amount >= 0 && amount <= ticket.price && reason.trim()) { onDiscount(amount, reason.trim()); onClose(); } }} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white">Appliquer</button></div><p className="mt-2 text-[11px] text-slate-400">Net actuel : {formatFCFA(ticketNetAmount(ticket))}. Le motif est obligatoire.</p></section>
          <section className="rounded-2xl border border-red-100 bg-red-50/50 p-4"><div className="flex items-center gap-2"><Ban className="h-4 w-4 text-red-700" /><h3 className="text-sm font-bold text-red-800">Annuler le ticket</h3></div><div className="mt-3 flex flex-col gap-2 sm:flex-row"><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motif d’annulation" className="min-w-0 flex-1 rounded-xl border border-red-200 bg-white px-3 py-2 text-sm" /><button type="button" onClick={() => { if (reason.trim()) { onCancel(reason.trim()); onClose(); } }} className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white">Confirmer l’annulation</button></div></section>
        </div>
      </div>
    </div>
  );
}
