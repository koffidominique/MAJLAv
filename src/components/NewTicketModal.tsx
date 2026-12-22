import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AnimatePresence, motion } from 'framer-motion';
import { X, ReceiptText, CheckCircle2 } from 'lucide-react';
import type { Bay, Station, WashFormulaId, Washer } from '../types';
import { VEHICLE_TYPES } from '../constants';
import { getFormulaPrice, getStationPricing } from '../utils/p1';
import { formatFCFA } from '../utils/format';
import { MOTION_SPRING } from './MotionPrimitives';
import { normalizePlate, ticketSchema, type TicketValues } from '../lib/validation/schemas';

interface CreateTicketInput {
  plateNumber: string;
  clientName: string;
  clientPhone: string;
  vehicleType: TicketValues['vehicleType'];
  formulaId: WashFormulaId;
  paymentMethod: 'cash';
  paid: boolean;
  bayId?: string;
  washerIds: string[];
  notes?: string;
}

interface Props {
  open: boolean;
  bays: Bay[];
  washers: Washer[];
  station?: Station;
  initialPlateNumber?: string;
  onClose: () => void;
  onCreate: (input: CreateTicketInput) => void;
}

const DEFAULT_VALUES: TicketValues = {
  plateNumber: '',
  clientName: '',
  clientPhone: '',
  vehicleType: 'berline',
  formulaId: 'complet',
  paymentMethod: 'cash',
  paid: false,
  bayId: '',
  washerIds: [],
  notes: '',
};

function FieldError({ message }: { message?: string }) {
  return message ? <p role="alert" className="mt-1 text-[0.6875rem] font-medium text-rose-600">{message}</p> : null;
}

export function NewTicketModal({ open, bays, washers, station, initialPlateNumber = '', onClose, onCreate }: Props) {
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<TicketValues>({
    resolver: zodResolver(ticketSchema),
    defaultValues: DEFAULT_VALUES,
  });

  useEffect(() => {
    if (open) {
      reset({
        ...DEFAULT_VALUES,
        plateNumber: initialPlateNumber ? normalizePlate(initialPlateNumber) : '',
      });
    }
  }, [open, initialPlateNumber, reset]);

  const freeBays = bays.filter((bay) => bay.status === 'available');
  const pricing = getStationPricing(station);
  const formulas = pricing.formulas.filter((item) => item.enabled);
  const vehicleType = watch('vehicleType');
  const selectedFormulaId = watch('formulaId');
  const selectedWasherIds = watch('washerIds') ?? [];
  const activeFormulaId = formulas.some((item) => item.formulaId === selectedFormulaId)
    ? selectedFormulaId
    : formulas[0]?.formulaId ?? selectedFormulaId;
  const price = getFormulaPrice(station, activeFormulaId as WashFormulaId, vehicleType);
  const formula = pricing.formulas.find((item) => item.formulaId === activeFormulaId) ?? pricing.formulas[0];

  const toggleWasher = (id: string) => {
    const next = selectedWasherIds.includes(id)
      ? selectedWasherIds.filter((value) => value !== id)
      : [...selectedWasherIds, id];
    setValue('washerIds', next, { shouldValidate: true });
  };

  const createTicket = (values: TicketValues) => {
    if (formulas.length === 0 || price <= 0) return;
    onCreate({
      plateNumber: normalizePlate(values.plateNumber),
      clientName: values.clientName?.trim() || 'Client comptoir',
      clientPhone: values.clientPhone?.trim() || '+225 ',
      vehicleType: values.vehicleType,
      formulaId: activeFormulaId as WashFormulaId,
      paymentMethod: 'cash',
      paid: values.paid,
      bayId: values.bayId || undefined,
      washerIds: values.washerIds,
      notes: values.notes?.trim() || undefined,
    });
    reset(DEFAULT_VALUES);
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
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                  <ReceiptText className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">Nouveau ticket de lavage</h2>
                  <p className="text-xs text-slate-500">Enregistrez le véhicule et lancez la baie en un clic</p>
                </div>
              </div>
              <button type="button" onClick={onClose} aria-label="Fermer" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit(createTicket)} className="mt-5 space-y-4" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Plaque d’immatriculation *</label>
                  <input
                    type="text"
                    {...register('plateNumber')}
                    placeholder="Ex. 4821 KY 01"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-100"
                  />
                  <FieldError message={errors.plateNumber?.message} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Type de véhicule</label>
                  <select {...register('vehicleType')} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600">
                    {VEHICLE_TYPES.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.label}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nom du client</label>
                  <input type="text" {...register('clientName')} placeholder="Ex. M. Koffi / VTC Yango" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-600" />
                  <FieldError message={errors.clientName?.message} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Téléphone (+225)</label>
                  <input type="tel" {...register('clientPhone')} placeholder="+225 07 00 00 00 00" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-600" />
                  <FieldError message={errors.clientPhone?.message} />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Prestation</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {formulas.map((item) => {
                    const active = activeFormulaId === item.formulaId;
                    const itemPrice = getFormulaPrice(station, item.formulaId, vehicleType);
                    return (
                      <button
                        key={item.formulaId}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setValue('formulaId', item.formulaId, { shouldValidate: true })}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-colors ${active ? 'border-sky-600 bg-sky-50 text-sky-950' : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'}`}
                      >
                        <span className="min-w-0 pr-2">
                          <span className="block text-xs font-bold truncate">{item.name}</span>
                          <span className="block text-[0.625rem] font-semibold text-sky-700">{item.category || 'Autres'}</span>
                          <span className="block text-[0.6875rem] text-slate-500 tabular-nums">~{item.estimatedMinutes} min</span>
                        </span>
                        <span className="font-mono text-xs font-bold tabular-nums shrink-0">{formatFCFA(itemPrice)}</span>
                      </button>
                    );
                  })}
                </div>
                <FieldError message={errors.formulaId?.message} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Assigner une baie tout de suite (optionnel)</label>
                  <select {...register('bayId')} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600">
                    <option value="">Mettre en file d’attente</option>
                    {freeBays.map((bay) => <option key={bay.id} value={bay.id}>{bay.name} (Libre)</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mode de paiement</label>
                  <div className="flex min-h-10 items-center rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">Espèces</div>
                </div>
              </div>

              {washers.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Laveur(s) assigné(s)</label>
                  <div className="flex flex-wrap gap-2">
                    {washers.map((washer) => {
                      const selected = selectedWasherIds.includes(washer.id);
                      return (
                        <button
                          key={washer.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => toggleWasher(washer.id)}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${selected ? 'border-sky-600 bg-sky-700 text-white' : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'}`}
                        >
                          {washer.fullName}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Note client (optionnel)</label>
                <input type="text" {...register('notes')} placeholder="Ex. Bien nettoyer le coffre, sans parfum" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-600" />
                <FieldError message={errors.notes?.message} />
              </div>

              <label className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 cursor-pointer">
                <input type="checkbox" {...register('paid')} className="h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-600" />
                <span className="text-xs font-semibold text-slate-800">Paiement déjà encaissé ({formatFCFA(price)})</span>
              </label>

              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500">Montant ticket {formula ? `(${formula.estimatedMinutes} min)` : '· aucune formule active'}</p>
                  <p className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">{formatFCFA(price)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Annuler</button>
                  <button type="submit" disabled={formulas.length === 0 || price <= 0 || isSubmitting} className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 whitespace-nowrap disabled:opacity-50">
                    <CheckCircle2 className="h-4 w-4" />Créer le ticket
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
