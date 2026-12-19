import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, ReceiptText, CheckCircle2 } from 'lucide-react';
import type { Bay, PaymentMethod, VehicleType, WashFormulaId, Washer } from '../types';
import { PAYMENT_METHODS, VEHICLE_TYPES, WASH_FORMULAS, computeWashPrice } from '../constants';
import { formatFCFA } from '../utils/format';
import { MOTION_SPRING } from './MotionPrimitives';

interface CreateTicketInput {
  plateNumber: string;
  clientName: string;
  clientPhone: string;
  vehicleType: VehicleType;
  formulaId: WashFormulaId;
  paymentMethod: PaymentMethod;
  paid: boolean;
  bayId?: string;
  washerIds: string[];
  notes?: string;
}

interface Props {
  open: boolean;
  bays: Bay[];
  washers: Washer[];
  onClose: () => void;
  onCreate: (input: CreateTicketInput) => void;
}

export function NewTicketModal({ open, bays, washers, onClose, onCreate }: Props) {
  const [plateNumber, setPlateNumber] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('+225 ');
  const [vehicleType, setVehicleType] = useState<VehicleType>('berline');
  const [formulaId, setFormulaId] = useState<WashFormulaId>('complet');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('wave');
  const [paid, setPaid] = useState(false);
  const [bayId, setBayId] = useState('');
  const [selectedWasherIds, setSelectedWasherIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');

  const freeBays = bays.filter((b) => b.status === 'available');
  const price = computeWashPrice(formulaId, vehicleType);
  const formula = WASH_FORMULAS.find((f) => f.id === formulaId) ?? WASH_FORMULAS[1];

  const toggleWasher = (id: string) => {
    setSelectedWasherIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!plateNumber.trim()) return;
    onCreate({
      plateNumber: plateNumber.trim().toUpperCase(),
      clientName: clientName.trim() || 'Client comptoir',
      clientPhone: clientPhone.trim(),
      vehicleType,
      formulaId,
      paymentMethod,
      paid,
      bayId: bayId || undefined,
      washerIds: selectedWasherIds,
      notes: notes.trim() || undefined,
    });
    setPlateNumber('');
    setClientName('');
    setClientPhone('+225 ');
    setBayId('');
    setSelectedWasherIds([]);
    setNotes('');
    setPaid(false);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 p-0 sm:p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 40 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 32 }}
            transition={MOTION_SPRING}
            className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl surface-elevated p-5 pb-safe sm:p-6"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200 sm:hidden" />
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
              <ReceiptText className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">Nouveau ticket de lavage</h2>
              <p className="text-xs text-slate-500">Enregistrez le véhicule et lancez la baie en un clic</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Plaque d’immatriculation *
              </label>
              <input
                type="text"
                required
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value)}
                placeholder="Ex. 4821 KY 01"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Type de véhicule
              </label>
              <select
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value as VehicleType)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600"
              >
                {VEHICLE_TYPES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nom du client</label>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Ex. M. Koffi / VTC Yango"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Téléphone (+225)</label>
              <input
                type="tel"
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
                placeholder="+225 07 00 00 00 00"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-600"
              />
            </div>
          </div>

          {/* Formula selection */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Formule de lavage</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {WASH_FORMULAS.map((f) => {
                const active = formulaId === f.id;
                const fPrice = computeWashPrice(f.id, vehicleType);
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFormulaId(f.id)}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-colors ${
                      active
                        ? 'border-sky-600 bg-sky-50 text-sky-950'
                        : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <p className="text-xs font-bold truncate">{f.name}</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">~{f.estimatedMinutes} min</p>
                    </div>
                    <span className="font-mono text-xs font-bold tabular-nums shrink-0">
                      {formatFCFA(fPrice)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bay & Washer optional immediate start */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Assigner une baie tout de suite (optionnel)
              </label>
              <select
                value={bayId}
                onChange={(e) => setBayId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600"
              >
                <option value="">Mettre en file d’attente</option>
                {freeBays.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} (Libre)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mode de paiement</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm.id} value={pm.id}>
                    {pm.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {washers.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Laveur(s) assigné(s)
              </label>
              <div className="flex flex-wrap gap-2">
                {washers.map((w) => {
                  const selected = selectedWasherIds.includes(w.id);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => toggleWasher(w.id)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        selected
                          ? 'border-sky-600 bg-sky-700 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {w.fullName}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Note client (optionnel)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex. Bien nettoyer le coffre, sans parfum"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-600"
            />
          </div>

          <label className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={paid}
              onChange={(e) => setPaid(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-600"
            />
            <span className="text-xs font-semibold text-slate-800">
              Paiement déjà encaissé ({formatFCFA(price)})
            </span>
          </label>

          {/* Total & submit */}
          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs text-slate-500">Montant ticket ({formula.estimatedMinutes} min)</p>
              <p className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">
                {formatFCFA(price)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 whitespace-nowrap"
              >
                <CheckCircle2 className="h-4 w-4" />
                Créer le ticket
              </button>
            </div>
          </div>
        </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
