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
  const [discountReason, setDiscountReason] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [price, setPrice] = useState(String(ticket.price));
  const [discount, setDiscount] = useState('0');
  const currentNet = ticketNetAmount(ticket);
  const isLocked = ticket.paid || ticket.status === 'completed' || ticket.status === 'cancelled';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-lg rounded-3xl bg-white p-5 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="font-display text-xl font-extrabold text-slate-900">Actions du ticket</h2>
            <p className="mt-1 text-xs text-slate-500">
              {ticket.ticketNumber} · {ticket.plateNumber} · Net : {formatFCFA(currentNet)}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        {isLocked && (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
            Ce ticket est déjà {ticket.status === 'cancelled' ? 'annulé' : ticket.paid ? 'encaissé' : 'terminé'}.
            Les modifications de prix, remises et annulations directes sont verrouillées pour préserver l’intégrité comptable.
          </div>
        )}

        <div className="mt-4 grid gap-4">
          <section className={`rounded-2xl border border-slate-200 p-4 ${isLocked ? 'opacity-60' : ''}`}>
            <div className="flex items-center gap-2">
              <Pencil className="h-4 w-4 text-sky-700" />
              <h3 className="text-sm font-bold text-slate-800">Modifier le prix</h3>
            </div>
            <div className="mt-3 flex gap-2">
              <input
                type="number"
                min="0"
                disabled={isLocked}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
              />
              <button
                type="button"
                disabled={isLocked}
                onClick={() => {
                  const value = Number(price);
                  if (Number.isFinite(value) && value >= 0) {
                    onPriceChange(value);
                    onClose();
                  }
                }}
                className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                Enregistrer
              </button>
            </div>
            <p className="mt-2 text-[0.6875rem] text-slate-400">La modification sera tracée dans le journal d’audit.</p>
          </section>

          <section className={`rounded-2xl border border-slate-200 p-4 ${isLocked ? 'opacity-60' : ''}`}>
            <div className="flex items-center gap-2">
              <Percent className="h-4 w-4 text-indigo-700" />
              <h3 className="text-sm font-bold text-slate-800">Appliquer une remise</h3>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <input
                type="number"
                min="0"
                max={currentNet}
                disabled={isLocked}
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                placeholder="Montant FCFA"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
              />
              <input
                disabled={isLocked}
                value={discountReason}
                onChange={(e) => setDiscountReason(e.target.value)}
                placeholder="Motif de la remise"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
              />
              <button
                type="button"
                disabled={isLocked}
                onClick={() => {
                  const amount = Number(discount);
                  if (Number.isFinite(amount) && amount > 0 && amount <= currentNet && discountReason.trim()) {
                    onDiscount(amount, discountReason.trim());
                    onClose();
                  }
                }}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                Appliquer
              </button>
            </div>
            <p className="mt-2 text-[0.6875rem] text-slate-400">Net actuel : {formatFCFA(currentNet)}. Le motif est obligatoire.</p>
          </section>

          <section className={`rounded-2xl border border-red-100 bg-red-50/50 p-4 ${isLocked ? 'opacity-60' : ''}`}>
            <div className="flex items-center gap-2">
              <Ban className="h-4 w-4 text-red-700" />
              <h3 className="text-sm font-bold text-red-800">Annuler le ticket</h3>
            </div>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                disabled={isLocked}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Motif d’annulation"
                className="min-w-0 flex-1 rounded-xl border border-red-200 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
              />
              <button
                type="button"
                disabled={isLocked}
                onClick={() => {
                  if (cancelReason.trim()) {
                    onCancel(cancelReason.trim());
                    onClose();
                  }
                }}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                Confirmer l’annulation
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
