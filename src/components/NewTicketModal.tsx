import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CameraOff,
  ArrowRight,
  Check,
  CheckCircle2,
  Lock,
  ReceiptText,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import type {
  Bay,
  ServiceTier,
  Station,
  VehicleDirtLevel,
  VehicleMetadata,
  VehicleType,
  WashFormulaId,
  Washer,
} from '../types';
import { VEHICLE_CATEGORIES } from '../constants';
import { formatDuration, formatFCFA } from '../utils/format';
import { ensureStationCatalog } from '../lib/serviceCatalog';
import {
  calculateTicketPricing,
  evaluatePackageAvailability,
  evaluateServiceAvailability,
  getServiceCompatibilityStatus,
  resolveLegacyFormulaPrice,
  resolveSupplementAmount,
  resolveUnitPrice,
  toIntegerFcfa,
} from '../lib/pricingEngine';
import { MOTION_SPRING } from './MotionPrimitives';
import { normalizePlate, ticketSchema } from '../lib/validation/schemas';
import { recognizePlate } from '../lib/plateOcr';

export interface CreateTicketInput {
  plateNumber: string;
  clientName: string;
  clientPhone: string;
  vehicleType: VehicleType;
  formulaId: WashFormulaId;
  paymentMethod: 'cash';
  paid: boolean;
  bayId?: string;
  washerIds: string[];
  notes?: string;
  vehicleMeta?: VehicleMetadata;
  packageId?: string;
  addonIds?: string[];
  addonQuantities?: Record<string, number>;
  addonQuotes?: Record<string, number>;
  supplementIds?: string[];
  packageQuotePrice?: number;
  discountAmount?: number;
  amountPaid?: number;
}

interface Props {
  open: boolean;
  bays: Bay[];
  washers: Washer[];
  station?: Station;
  initialPlateNumber?: string;
  canApplyDiscounts?: boolean;
  canCollectPayment?: boolean;
  onClose: () => void;
  onCreate: (input: CreateTicketInput) => void;
}

type Step = 1 | 2 | 3 | 4;

const STEP_LABELS: Record<Step, string> = {
  1: 'Véhicule',
  2: 'Forfait',
  3: 'Options',
  4: 'Validation',
};

const TIER_BADGES: Record<ServiceTier, string> = {
  standard: 'bg-slate-100 text-slate-700',
  premium: 'bg-sky-100 text-sky-800',
  prestige: 'bg-amber-100 text-amber-900',
  custom: 'bg-indigo-100 text-indigo-800',
};

const DIRT_LEVELS: Array<{ value: VehicleDirtLevel; label: string }> = [
  { value: 'leger', label: 'Léger' },
  { value: 'normal', label: 'Normal' },
  { value: 'sale', label: 'Sale' },
  { value: 'tres_sale', label: 'Très sale' },
];

export function NewTicketModal({
  open,
  bays,
  washers,
  station,
  initialPlateNumber = '',
  canApplyDiscounts = true,
  canCollectPayment = true,
  onClose,
  onCreate,
}: Props) {
  const catalog = useMemo(() => ensureStationCatalog(station), [station]);
  const freeBays = bays.filter((bay) => bay.status === 'available');
  const activePackages = (catalog.packages ?? []).filter((pkg) => !pkg.archived && pkg.enabled);
  const activeFormulas = catalog.formulas.filter((item) => item.enabled);
  const activeServices = (catalog.services ?? []).filter((svc) => !svc.archived && svc.enabled);
  const activeSupplements = (catalog.supplements ?? []).filter((sup) => sup.enabled);
  const equipments = catalog.equipments ?? [];

  const [step, setStep] = useState<Step>(1);
  const [plateNumber, setPlateNumber] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('berline');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [dirtLevel, setDirtLevel] = useState<VehicleDirtLevel>('normal');
  const [seatCount, setSeatCount] = useState('');
  const [selectedPackageId, setSelectedPackageId] = useState<string>('');
  const [selectedFormulaId, setSelectedFormulaId] = useState<string>('');
  const [packageQuotePrice, setPackageQuotePrice] = useState('');
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [addonQuantities, setAddonQuantities] = useState<Record<string, number>>({});
  const [addonQuotes, setAddonQuotes] = useState<Record<string, number>>({});
  const [supplementIds, setSupplementIds] = useState<string[]>([]);
  const [bayId, setBayId] = useState('');
  const [washerIds, setWasherIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [discountAmount, setDiscountAmount] = useState('');
  const [paid, setPaid] = useState(false);
  const [partialAmount, setPartialAmount] = useState('');
  const [addonQuery, setAddonQuery] = useState('');
  const [addonCategory, setAddonCategory] = useState('all');
  const [error, setError] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [readingPlate, setReadingPlate] = useState(false);
  const [cameraMessage, setCameraMessage] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (!open) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setCameraActive(false);
      return;
    }
    setStep(1);
    setPlateNumber(initialPlateNumber ? normalizePlate(initialPlateNumber) : '');
    setClientName('');
    setClientPhone('');
    setVehicleType('berline');
    setBrand('');
    setModel('');
    setDirtLevel('normal');
    setSeatCount('');
    const firstSelectablePkg = activePackages.find(
      (pkg) =>
        evaluatePackageAvailability(pkg, 'berline', activeServices, equipments).selectable &&
        (resolveUnitPrice(pkg, 'berline').configured || resolveUnitPrice(pkg, 'berline').isOnQuote)
    );
    const firstFml = activeFormulas[0]?.formulaId ?? '';
    setSelectedPackageId(firstSelectablePkg?.id ?? '');
    setSelectedFormulaId(firstSelectablePkg ? '' : firstFml);
    setPackageQuotePrice('');
    setAddonIds([]);
    setAddonQuantities({});
    setAddonQuotes({});
    setSupplementIds([]);
    setBayId('');
    setWasherIds([]);
    setNotes('');
    setDiscountAmount('');
    setPaid(false);
    setPartialAmount('');
    setAddonQuery('');
    setAddonCategory('all');
    setError('');
  }, [open, initialPlateNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!cameraActive || !open) return;
    let cancelled = false;
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (cancelled) { stream.getTracks().forEach((track) => track.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraError('');
      } catch {
        if (!cancelled) {
          setCameraActive(false);
          setCameraError('Caméra indisponible. Autorisez l’accès à la caméra ou saisissez la plaque manuellement.');
        }
      }
    })();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [cameraActive, open]);

  const capturePlate = async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth) {
      setCameraMessage('La caméra démarre, veuillez patienter.');
      return;
    }
    setReadingPlate(true);
    setCameraMessage('Lecture de la plaque en cours…');
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
    try {
      const candidate = await recognizePlate(canvas);
      if (candidate) {
        setPlateNumber(normalizePlate(candidate));
        setCameraMessage(`Plaque détectée : ${normalizePlate(candidate)}. Vérifiez-la avant de continuer.`);
      } else setCameraMessage('Plaque non reconnue. Rapprochez-la, améliorez l’éclairage ou saisissez-la manuellement.');
    } catch {
      setCameraMessage('Lecture OCR indisponible. Vous pouvez saisir la plaque manuellement.');
    } finally { setReadingPlate(false); }
  };

  // When vehicle type or package changes, drop incompatible or already-included add-ons so totals stay honest.
  const selectedPackage = selectedPackageId
    ? activePackages.find((pkg) => pkg.id === selectedPackageId)
    : undefined;

  const includedServiceIds = useMemo(
    () => new Set<string>(selectedPackage?.serviceIds ?? []),
    [selectedPackage]
  );

  useEffect(() => {
    if (selectedPackageId) {
      const pkg = activePackages.find((p) => p.id === selectedPackageId);
      if (pkg && !evaluatePackageAvailability(pkg, vehicleType, activeServices, equipments).selectable) {
        const fallbackPkg = activePackages.find((p) =>
          evaluatePackageAvailability(p, vehicleType, activeServices, equipments).selectable
        );
        setSelectedPackageId(fallbackPkg?.id ?? '');
        if (!fallbackPkg && activeFormulas[0]) {
          setSelectedFormulaId(activeFormulas[0].formulaId);
        }
      }
    }
    setAddonIds((prev) =>
      prev.filter((id) => {
        const svc = activeServices.find((s) => s.id === id);
        if (!svc) return false;
        return evaluateServiceAvailability(svc, vehicleType, equipments, includedServiceIds).selectable;
      })
    );
  }, [vehicleType, selectedPackageId]); // eslint-disable-line react-hooks/exhaustive-deps

  const calculation = useMemo(
    () =>
      calculateTicketPricing({
        pricing: catalog,
        vehicleType,
        packageId: selectedPackageId || undefined,
        formulaId: selectedPackageId ? undefined : selectedFormulaId || undefined,
        packageQuotePrice: packageQuotePrice ? toIntegerFcfa(Number(packageQuotePrice)) : undefined,
        addonIds,
        addonQuantities,
        addonQuotes,
        supplementIds,
        discountAmount: canApplyDiscounts && discountAmount ? toIntegerFcfa(Number(discountAmount)) : 0,
      }),
    [
      catalog,
      vehicleType,
      selectedPackageId,
      selectedFormulaId,
      packageQuotePrice,
      addonIds,
      addonQuantities,
      addonQuotes,
      supplementIds,
      discountAmount,
      canApplyDiscounts,
    ]
  );

  const toggleAddon = (serviceId: string) => {
    setAddonIds((prev) => {
      if (prev.includes(serviceId)) return prev.filter((id) => id !== serviceId);
      return [...prev, serviceId];
    });
  };

  const toggleSupplement = (supId: string) => {
    setSupplementIds((prev) => (prev.includes(supId) ? prev.filter((id) => id !== supId) : [...prev, supId]));
  };

  const toggleWasher = (id: string) => {
    setWasherIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const goNext = () => {
    setError('');
    if (step === 1) {
      setStep(2);
      return;
    }
    if (step === 2) {
      if (!selectedPackageId && !selectedFormulaId) {
        setError('Sélectionnez un forfait ou une formule compatible pour ce véhicule.');
        return;
      }
      if (selectedPackage) {
        const priceInfo = resolveUnitPrice(selectedPackage, vehicleType);
        if (priceInfo.isOnQuote && toIntegerFcfa(Number(packageQuotePrice)) <= 0) {
          setError('Ce forfait est sur devis : renseignez le montant approuvé avant de continuer.');
          return;
        }
        if (!priceInfo.isOnQuote && !priceInfo.configured) {
          setError(`Le tarif du forfait « ${selectedPackage.name} » n’est pas configuré pour ce véhicule.`);
          return;
        }
      }
      setStep(3);
      return;
    }
    if (step === 3) {
      if (!calculation.ok && calculation.errors.length > 0) {
        setError(calculation.errors[0]!);
        return;
      }
      setStep(4);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!calculation.ok || calculation.subtotal <= 0) {
      setError(calculation.errors[0] ?? 'Vérifiez la sélection et les montants avant de créer le ticket.');
      return;
    }
    const vehicleMeta: VehicleMetadata | undefined =
      brand.trim() || model.trim() || seatCount || dirtLevel !== 'normal'
        ? {
            brand: brand.trim() || undefined,
            model: model.trim() || undefined,
            dirtLevel,
            seatCount: seatCount ? Math.max(1, Math.min(120, Math.round(Number(seatCount)))) : undefined,
          }
        : undefined;

    const payload: CreateTicketInput = {
      plateNumber: normalizePlate(plateNumber),
      clientName: clientName.trim() || 'Client comptoir',
      clientPhone: clientPhone.trim() || '+225 ',
      vehicleType,
      formulaId: (selectedPackageId || selectedFormulaId) as WashFormulaId,
      paymentMethod: 'cash',
      paid: canCollectPayment ? paid : false,
      bayId: bayId || undefined,
      washerIds,
      notes: notes.trim() || undefined,
      vehicleMeta,
      packageId: selectedPackageId || undefined,
      addonIds: addonIds.length > 0 ? addonIds : undefined,
      addonQuantities: addonIds.length > 0 ? addonQuantities : undefined,
      addonQuotes: addonIds.length > 0 ? addonQuotes : undefined,
      supplementIds: supplementIds.length > 0 ? supplementIds : undefined,
      packageQuotePrice: packageQuotePrice ? toIntegerFcfa(Number(packageQuotePrice)) : undefined,
      discountAmount: canApplyDiscounts && discountAmount ? toIntegerFcfa(Number(discountAmount)) : undefined,
      amountPaid: canCollectPayment && !paid && partialAmount ? Math.min(calculation.netTotal, toIntegerFcfa(Number(partialAmount))) : undefined,
    };

    const parsed = ticketSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Vérifiez les informations du ticket.');
      return;
    }
    onCreate(payload);
    onClose();
  };

  const addonCandidates = useMemo(
    () => activeServices.filter((svc) => svc.isAddon !== false),
    [activeServices]
  );

  const addonCategories = useMemo(
    () => [...new Set(addonCandidates.map((svc) => svc.category))],
    [addonCandidates]
  );

  const visibleAddons = useMemo(() => {
    const q = addonQuery.trim().toLocaleLowerCase('fr-FR');
    return addonCandidates.filter((service) => {
      if (addonCategory !== 'all' && service.category !== addonCategory) return false;
      if (!q) return true;
      return `${service.name} ${service.category}`.toLocaleLowerCase('fr-FR').includes(q);
    });
  }, [addonCandidates, addonQuery, addonCategory]);

  const balanceDue = !canCollectPayment || paid
    ? calculation.netTotal * (!canCollectPayment ? 1 : 0)
    : Math.max(0, calculation.netTotal - (partialAmount ? toIntegerFcfa(Number(partialAmount)) : 0));

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-sm sm:items-center sm:p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 36 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 28 }}
            transition={MOTION_SPRING}
            className="surface-elevated flex max-h-[92vh] w-full flex-col rounded-t-3xl pb-safe sm:max-w-2xl sm:rounded-3xl"
          >
            {/* Header */}
            <div className="border-b border-slate-100 px-5 pt-4 pb-3 sm:px-6">
              <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-slate-200 sm:hidden" />
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                    <ReceiptText className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">Nouveau ticket de lavage</h2>
                    <p className="text-xs text-slate-500">Étape {step}/4 · {STEP_LABELS[step]}</p>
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

              {/* Stepper */}
              <div className="mt-3 grid grid-cols-4 gap-1.5">
                {([1, 2, 3, 4] as Step[]).map((idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => idx < step && setStep(idx)}
                    className={`rounded-lg px-2 py-1.5 text-[0.6875rem] font-bold transition-colors ${
                      idx === step
                        ? 'bg-sky-700 text-white'
                        : idx < step
                          ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                          : 'bg-slate-100 text-slate-400'
                    }`}
                  >
                    {idx}. {STEP_LABELS[idx]}
                  </button>
                ))}
              </div>
            </div>

            {/* Body */}
            <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
                {error && (
                  <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                {/* STEP 1: Vehicle & client */}
                {step === 1 && (
                  <div className="space-y-4">
                    <div>
                      <p className="mb-2 text-xs font-semibold text-slate-700">Catégorie de véhicule *</p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {VEHICLE_CATEGORIES.map((category) => {
                          const active = vehicleType === category.id;
                          return (
                            <button
                              key={category.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setVehicleType(category.id)}
                              className={`rounded-xl border p-3 text-left transition-colors ${
                                active
                                  ? 'border-sky-600 bg-sky-50 text-sky-950'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <p className="text-xs font-bold">{category.label}</p>
                              <p className="mt-0.5 line-clamp-1 text-[0.625rem] text-slate-500">{category.description}</p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="text-xs font-semibold text-slate-700">
                        Plaque d’immatriculation <span className="font-normal text-slate-500">(optionnelle)</span>
                        <input
                          type="text"
                          value={plateNumber}
                          onChange={(event) => setPlateNumber(event.target.value)}
                          placeholder="Ex. 4821 KY 01"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase outline-none focus:border-sky-600"
                        />
                        <button type="button" onClick={() => { setCameraError(''); setCameraMessage(''); setCameraActive((active) => !active); }} className="mt-2 inline-flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-800">
                          {cameraActive ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
                          {cameraActive ? 'Désactiver la caméra' : 'Scanner la plaque'}
                        </button>
                        {cameraError && <p role="alert" className="mt-2 text-xs text-rose-700">{cameraError}</p>}
                        {cameraMessage && <p aria-live="polite" className="mt-2 text-xs text-slate-600">{cameraMessage}</p>}
                        {cameraActive && <div className="mt-2 overflow-hidden rounded-xl bg-slate-950">
                          <video ref={videoRef} muted playsInline className="aspect-video w-full object-cover" />
                          <button type="button" disabled={readingPlate} onClick={() => void capturePlate()} className="m-2 inline-flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs font-bold text-slate-900 disabled:opacity-50">
                            <Camera className="h-4 w-4" />{readingPlate ? 'Lecture…' : 'Capturer et lire'}
                          </button>
                        </div>}
                      </label>
                      <label className="text-xs font-semibold text-slate-700">
                        Niveau de salissure
                        <select
                          value={dirtLevel}
                          onChange={(event) => setDirtLevel(event.target.value as VehicleDirtLevel)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600"
                        >
                          {DIRT_LEVELS.map((lvl) => (
                            <option key={lvl.value} value={lvl.value}>{lvl.label}</option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="text-xs font-semibold text-slate-700">
                        Nom du client
                        <input
                          type="text"
                          value={clientName}
                          onChange={(event) => setClientName(event.target.value)}
                          placeholder="Ex. M. Koffi / VTC Yango"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-600"
                        />
                      </label>
                      <label className="text-xs font-semibold text-slate-700">
                        Téléphone (+225)
                        <input
                          type="tel"
                          value={clientPhone}
                          onChange={(event) => setClientPhone(event.target.value)}
                          placeholder="+225 07 00 00 00 00"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-600"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3 sm:grid-cols-3">
                      <label className="text-[0.6875rem] font-semibold text-slate-600">
                        Marque (opt.)
                        <input
                          type="text"
                          value={brand}
                          onChange={(event) => setBrand(event.target.value)}
                          placeholder="Toyota"
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </label>
                      <label className="text-[0.6875rem] font-semibold text-slate-600">
                        Modèle (opt.)
                        <input
                          type="text"
                          value={model}
                          onChange={(event) => setModel(event.target.value)}
                          placeholder="Rav4 / Hilux"
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </label>
                      <label className="text-[0.6875rem] font-semibold text-slate-600">
                        Places (opt.)
                        <input
                          type="number"
                          min={1}
                          max={120}
                          value={seatCount}
                          onChange={(event) => setSeatCount(event.target.value)}
                          placeholder="5"
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {/* STEP 2: Package or legacy formula */}
                {step === 2 && (
                  <div className="space-y-4">
                    {activePackages.length > 0 && (
                      <div>
                        <p className="mb-2 text-xs font-semibold text-slate-700">Forfaits disponibles</p>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          {activePackages.map((pkg) => {
                            const availability = evaluatePackageAvailability(pkg, vehicleType, activeServices, equipments);
                            const priceInfo = resolveUnitPrice(pkg, vehicleType);
                            const active = selectedPackageId === pkg.id;
                            const compatibleIncluded = pkg.serviceIds
                              .map((id) => activeServices.find((s) => s.id === id))
                              .filter((s): s is NonNullable<typeof s> => Boolean(s) && getServiceCompatibilityStatus(s!, vehicleType) !== 'no');
                            const unconfiguredPrice = !priceInfo.isOnQuote && !priceInfo.configured;
                            return (
                              <button
                                key={pkg.id}
                                type="button"
                                disabled={!availability.selectable || unconfiguredPrice}
                                aria-pressed={active}
                                onClick={() => {
                                  setSelectedPackageId(pkg.id);
                                  setSelectedFormulaId('');
                                  setPackageQuotePrice('');
                                }}
                                className={`flex flex-col rounded-2xl border p-3.5 text-left transition-colors ${
                                  active
                                    ? 'border-sky-600 bg-sky-50'
                                    : availability.selectable && !unconfiguredPrice
                                      ? 'border-slate-200 bg-white hover:bg-slate-50'
                                      : 'cursor-not-allowed border-slate-100 bg-slate-50 opacity-60'
                                }`}
                              >
                                <div className="flex w-full items-start justify-between gap-2">
                                  <div>
                                    <span className={`inline-block rounded-md px-2 py-0.5 text-[0.625rem] font-bold uppercase ${TIER_BADGES[pkg.tier]}`}>
                                      {pkg.tier}
                                    </span>
                                    <h3 className="mt-1 text-sm font-bold text-slate-900">{pkg.name}</h3>
                                  </div>
                                  <span className={`font-mono text-xs font-extrabold tabular-nums ${unconfiguredPrice ? 'text-amber-700' : 'text-slate-900'}`}>
                                    {priceInfo.isOnQuote ? 'Sur devis' : unconfiguredPrice ? 'À config.' : formatFCFA(priceInfo.amount)}
                                  </span>
                                </div>
                                <p className="mt-1 text-[0.6875rem] text-slate-500">
                                  {compatibleIncluded.length} prestation(s) incluse(s) · ~{formatDuration(pkg.estimatedMinutes)}
                                </p>
                                {!availability.selectable && (
                                  <p className="mt-1.5 inline-flex items-center gap-1 text-[0.625rem] font-semibold text-rose-700">
                                    {availability.blockedBy.length > 0 ? <Wrench className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                                    {availability.reason}
                                  </p>
                                )}
                                {availability.selectable && availability.warnings.length > 0 && (
                                  <p className="mt-1.5 text-[0.625rem] font-semibold text-amber-700">
                                    Matériel optionnel indispo : {availability.warnings.map((w) => w.name).join(', ')}
                                  </p>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {selectedPackage && resolveUnitPrice(selectedPackage, vehicleType).isOnQuote && (
                      <label className="block rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                        Montant du forfait sur devis (approuvé par le client, FCFA) *
                        <input
                          type="number"
                          min={1}
                          step={100}
                          required
                          value={packageQuotePrice}
                          onChange={(event) => setPackageQuotePrice(event.target.value)}
                          placeholder="Ex. 25000"
                          className="mt-1.5 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
                        />
                      </label>
                    )}

                    {activeFormulas.length > 0 && (
                      <div>
                        <p className="mb-2 text-xs font-semibold text-slate-500">Ou formule rapide historique</p>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {activeFormulas.map((formula) => {
                            const active = !selectedPackageId && selectedFormulaId === formula.formulaId;
                            const itemPrice = resolveLegacyFormulaPrice(formula, vehicleType);
                            return (
                              <button
                                key={formula.formulaId}
                                type="button"
                                aria-pressed={active}
                                onClick={() => {
                                  setSelectedPackageId('');
                                  setSelectedFormulaId(formula.formulaId);
                                }}
                                className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs ${
                                  active
                                    ? 'border-sky-600 bg-sky-50 text-sky-950'
                                    : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                                }`}
                              >
                                <span className="min-w-0 pr-2">
                                  <span className="block truncate font-bold">{formula.name}</span>
                                  <span className="block text-[0.625rem] text-slate-500">~{formula.estimatedMinutes} min</span>
                                </span>
                                <span className="shrink-0 font-mono font-bold tabular-nums">{formatFCFA(itemPrice)}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* STEP 3: Compatible add-ons & supplements */}
                {step === 3 && (
                  <div className="space-y-4">
                    <div>
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-700">Prestations additionnelles (compatibles uniquement)</p>
                        {includedServiceIds.size > 0 && (
                          <span className="text-[0.625rem] font-semibold text-emerald-700">
                            {calculation.serviceItems.filter((item) => item.kind === 'included_service').length} déjà incluse(s) dans le forfait (0 FCFA)
                          </span>
                        )}
                      </div>
                      <div className="mb-2 flex flex-wrap gap-2">
                        <input
                          type="search"
                          value={addonQuery}
                          onChange={(event) => setAddonQuery(event.target.value)}
                          placeholder="Rechercher une option…"
                          aria-label="Rechercher une option"
                          className="min-w-[160px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-sky-600"
                        />
                        <select
                          value={addonCategory}
                          onChange={(event) => setAddonCategory(event.target.value)}
                          aria-label="Filtrer par catégorie d’option"
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-sky-600"
                        >
                          <option value="all">Toutes catégories</option>
                          {addonCategories.map((cat) => (
                            <option key={cat} value={cat}>{cat}</option>
                          ))}
                        </select>
                      </div>
                      <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                        {visibleAddons.map((service) => {
                          const availability = evaluateServiceAvailability(service, vehicleType, equipments, includedServiceIds);
                          if (!availability.compatible) return null;
                          const priceInfo = resolveUnitPrice(service, vehicleType);
                          const checked = addonIds.includes(service.id);
                          const qty = addonQuantities[service.id] ?? 1;

                          if (availability.includedInPackage) {
                            return (
                              <div key={service.id} className="flex items-center justify-between rounded-xl border border-emerald-100 bg-emerald-50/50 px-3 py-2 text-xs">
                                <span className="flex items-center gap-2 font-medium text-emerald-900">
                                  <Check className="h-3.5 w-3.5" />
                                  {service.name}
                                </span>
                                <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[0.625rem] font-bold text-emerald-800">Inclus</span>
                              </div>
                            );
                          }

                          return (
                            <div
                              key={service.id}
                              className={`rounded-xl border px-3 py-2 text-xs ${
                                checked
                                  ? 'border-sky-500 bg-sky-50/70'
                                  : availability.selectable
                                    ? 'border-slate-200 bg-white'
                                    : 'border-slate-100 bg-slate-50 opacity-65'
                              }`}
                            >
                              <label className={`flex items-center justify-between gap-2 ${availability.selectable ? 'cursor-pointer' : 'cursor-not-allowed'}`}>
                                <span className="flex min-w-0 items-center gap-2">
                                  <input
                                    type="checkbox"
                                    disabled={!availability.selectable}
                                    checked={checked}
                                    onChange={() => toggleAddon(service.id)}
                                  />
                                  <span className="min-w-0">
                                    <span className="block truncate font-semibold text-slate-900">{service.name}</span>
                                    <span className="block text-[0.625rem] text-slate-500">
                                      {service.category}
                                      {!availability.selectable && availability.reason ? ` · ${availability.reason}` : ''}
                                    </span>
                                  </span>
                                </span>
                                <span className="shrink-0 font-mono font-bold tabular-nums text-slate-800">
                                  {priceInfo.isOnQuote ? 'Sur devis' : formatFCFA(priceInfo.amount)}
                                </span>
                              </label>
                              {checked && service.pricingMode === 'by_quantity' && (
                                <div className="mt-2 flex items-center gap-2 pl-6">
                                  <span className="text-[0.6875rem] text-slate-600">Quantité ({service.unitLabel || 'unité'}) :</span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={100}
                                    value={qty}
                                    onChange={(event) =>
                                      setAddonQuantities((prev) => ({
                                        ...prev,
                                        [service.id]: Math.max(1, Math.min(100, Math.round(Number(event.target.value) || 1))),
                                      }))
                                    }
                                    className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                                  />
                                </div>
                              )}
                              {checked && priceInfo.isOnQuote && (
                                <div className="mt-2 flex items-center gap-2 pl-6">
                                  <span className="text-[0.6875rem] font-semibold text-amber-800">Devis approuvé (FCFA) :</span>
                                  <input
                                    type="number"
                                    min={1}
                                    step={100}
                                    value={addonQuotes[service.id] ?? ''}
                                    onChange={(event) =>
                                      setAddonQuotes((prev) => ({
                                        ...prev,
                                        [service.id]: toIntegerFcfa(Number(event.target.value)),
                                      }))
                                    }
                                    className="w-28 rounded-lg border border-amber-300 bg-white px-2 py-1 font-mono text-xs"
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {activeSupplements.length > 0 && (
                      <div>
                        <p className="mb-2 text-xs font-semibold text-slate-700">Suppléments (avec accord du client)</p>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {activeSupplements.map((sup) => {
                            const amount = resolveSupplementAmount(sup, vehicleType);
                            const checked = supplementIds.includes(sup.id);
                            return (
                              <label
                                key={sup.id}
                                className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                                  checked ? 'border-amber-400 bg-amber-50' : 'border-slate-200 bg-white hover:bg-slate-50'
                                }`}
                              >
                                <span className="flex min-w-0 items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleSupplement(sup.id)}
                                  />
                                  <span className="truncate font-semibold text-slate-900">{sup.name}</span>
                                </span>
                                <span className="shrink-0 font-mono font-bold tabular-nums text-amber-900">
                                  +{formatFCFA(amount)}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* STEP 4: Assignment & final summary */}
                {step === 4 && (
                  <div className="space-y-4">
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs">
                      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                        <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                          <Sparkles className="h-3.5 w-3.5 text-sky-700" />
                          Récapitulatif détaillé ({calculation.estimatedMinutes} min)
                        </span>
                        <span className="font-mono font-bold text-slate-600">{normalizePlate(plateNumber)}</span>
                      </div>
                      <ul className="mt-2.5 space-y-1.5">
                        {calculation.serviceItems
                          .filter((item) => item.kind !== 'included_service')
                          .map((item) => (
                            <li key={item.id} className="flex items-center justify-between gap-2">
                              <span className="truncate text-slate-700">
                                {item.quantity > 1 ? `${item.quantity}× ` : ''}
                                {item.name}
                              </span>
                              <span className="shrink-0 font-mono font-semibold tabular-nums text-slate-900">
                                {formatFCFA(item.totalPrice)}
                              </span>
                            </li>
                          ))}
                      </ul>
                      {calculation.discountAmount > 0 && (
                        <div className="mt-2 flex justify-between text-indigo-700">
                          <span>Remise</span>
                          <span className="font-mono font-semibold">-{formatFCFA(calculation.discountAmount)}</span>
                        </div>
                      )}
                      <div className="mt-2.5 flex items-baseline justify-between border-t border-slate-200 pt-2">
                        <span className="font-bold uppercase tracking-wide text-slate-600">Net à payer</span>
                        <span className="font-display text-xl font-extrabold tabular-nums text-slate-950">
                          {formatFCFA(calculation.netTotal)}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="text-xs font-semibold text-slate-700">
                        Assigner une baie (optionnel)
                        <select
                          value={bayId}
                          onChange={(event) => setBayId(event.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                        >
                          <option value="">Mettre en file d’attente</option>
                          {freeBays.map((bay) => (
                            <option key={bay.id} value={bay.id}>{bay.name} (Libre)</option>
                          ))}
                        </select>
                      </label>
                      {canApplyDiscounts ? (
                        <label className="text-xs font-semibold text-slate-700">
                          Remise (FCFA, optionnel)
                          <input
                            type="number"
                            min={0}
                            max={calculation.subtotal}
                            step={100}
                            value={discountAmount}
                            onChange={(event) => setDiscountAmount(event.target.value)}
                            placeholder="0"
                            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                          />
                        </label>
                      ) : (
                        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[0.6875rem] text-slate-500">
                          <Lock className="h-3.5 w-3.5 shrink-0" />
                          Remises non autorisées pour votre rôle.
                        </div>
                      )}
                    </div>

                    {washers.length > 0 && (
                      <div>
                        <p className="mb-1.5 text-xs font-semibold text-slate-700">Laveur(s) assigné(s)</p>
                        <div className="flex flex-wrap gap-2">
                          {washers.map((washer) => {
                            const selected = washerIds.includes(washer.id);
                            return (
                              <button
                                key={washer.id}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => toggleWasher(washer.id)}
                                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                                  selected
                                    ? 'border-sky-600 bg-sky-700 text-white'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                {washer.fullName}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <label className="block text-xs font-semibold text-slate-700">
                      Note client / consignes (optionnel)
                      <input
                        type="text"
                        value={notes}
                        onChange={(event) => setNotes(event.target.value)}
                        placeholder="Ex. Bien nettoyer le coffre, sans parfum"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>

                    {canCollectPayment ? (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                          <input
                            type="checkbox"
                            checked={paid}
                            onChange={(event) => setPaid(event.target.checked)}
                            className="h-4 w-4 rounded border-slate-300 text-sky-700"
                          />
                          <span className="text-xs font-semibold text-slate-800">
                            Encaissé en totalité ({formatFCFA(calculation.netTotal)})
                          </span>
                        </label>
                        {!paid && (
                          <label className="text-xs font-semibold text-slate-700">
                            Acompte versé (reste : {formatFCFA(balanceDue)})
                            <input
                              type="number"
                              min={0}
                              max={calculation.netTotal}
                              step={100}
                              value={partialAmount}
                              onChange={(event) => setPartialAmount(event.target.value)}
                              placeholder="0"
                              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
                            />
                            {partialAmount && toIntegerFcfa(Number(partialAmount)) >= calculation.netTotal && calculation.netTotal > 0 && (
                              <span className="mt-0.5 block text-[0.625rem] font-medium text-emerald-700">
                                Le ticket sera marqué encaissé en totalité.
                              </span>
                            )}
                          </label>
                        )}
                      </div>
                    ) : (
                      <p className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                        <Lock className="h-3.5 w-3.5 shrink-0" />
                        Votre rôle ne permet pas d’encaisser : le ticket sera créé en attente de paiement.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5 sm:px-6">
                <div>
                  <p className="text-[0.6875rem] text-slate-500">
                    Total estimé ({formatDuration(calculation.estimatedMinutes)})
                  </p>
                  <p className="font-display text-xl font-extrabold tabular-nums text-slate-900">
                    {formatFCFA(calculation.netTotal)}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {step > 1 ? (
                    <button
                      type="button"
                      onClick={() => { setError(''); setStep((prev) => (prev - 1) as Step); }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Retour
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      Annuler
                    </button>
                  )}

                  {step < 4 ? (
                    <button
                      type="button"
                      onClick={goNext}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-sky-800"
                    >
                      Suivant
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!calculation.ok || calculation.subtotal <= 0}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Créer le ticket
                    </button>
                  )}
                </div>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
