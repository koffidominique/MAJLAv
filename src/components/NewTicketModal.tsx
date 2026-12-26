import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  Check,
  ChevronDown,
  Clock,
  Lock,
  Play,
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
import { formatDuration, formatFCFA } from '../utils/format';
import { ensureStationCatalog, getStationVehicleCategories } from '../lib/serviceCatalog';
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
  const freeBays = useMemo(() => bays.filter((bay) => bay.status === 'available'), [bays]);
  const activePackages = useMemo(
    () => (catalog.packages ?? []).filter((pkg) => !pkg.archived && pkg.enabled),
    [catalog.packages]
  );
  const activeFormulas = useMemo(
    () => catalog.formulas.filter((item) => item.enabled),
    [catalog.formulas]
  );
  const activeServices = useMemo(
    () => (catalog.services ?? []).filter((svc) => !svc.archived && svc.enabled),
    [catalog.services]
  );
  const activeSupplements = useMemo(
    () => (catalog.supplements ?? []).filter((sup) => sup.enabled),
    [catalog.supplements]
  );
  const equipments = catalog.equipments ?? [];
  const activeVehicleCategories = useMemo(
    () => getStationVehicleCategories(catalog),
    [catalog]
  );
  const defaultVehicleId = useMemo(
    () =>
      activeVehicleCategories.find((v) => v.id === 'berline')?.id ??
      activeVehicleCategories[0]?.id ??
      'berline',
    [activeVehicleCategories]
  );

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
  const [isAutoBay, setIsAutoBay] = useState(false);
  const [isAutoWasher, setIsAutoWasher] = useState(false);
  const [notes, setNotes] = useState('');
  const [discountAmount, setDiscountAmount] = useState('');
  const [paid, setPaid] = useState(false);
  const [partialAmount, setPartialAmount] = useState('');
  const [addonQuery, setAddonQuery] = useState('');
  const [addonCategory, setAddonCategory] = useState('all');
  const [showOptions, setShowOptions] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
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
    setPlateNumber(initialPlateNumber ? normalizePlate(initialPlateNumber) : '');
    setClientName('');
    setClientPhone('');
    setVehicleType(defaultVehicleId);
    setBrand('');
    setModel('');
    setDirtLevel('normal');
    setSeatCount('');
    const firstSelectablePkg = activePackages.find(
      (pkg) =>
        evaluatePackageAvailability(pkg, defaultVehicleId, activeServices, equipments).selectable &&
        (resolveUnitPrice(pkg, defaultVehicleId).configured || resolveUnitPrice(pkg, defaultVehicleId).isOnQuote)
    );
    const firstFml = activeFormulas[0]?.formulaId ?? '';
    setSelectedPackageId(firstSelectablePkg?.id ?? '');
    setSelectedFormulaId(firstSelectablePkg ? '' : firstFml);
    setPackageQuotePrice('');
    setAddonIds([]);
    setAddonQuantities({});
    setAddonQuotes({});
    setSupplementIds([]);

    // Affectation automatique d'une baie libre et d'un laveur disponible
    const defaultBay = freeBays[0]?.id ?? '';
    const defaultWasher =
      washers.find((w) => w.status === 'disponible')?.id ?? washers[0]?.id ?? '';
    setBayId(defaultBay);
    setWasherIds(defaultWasher ? [defaultWasher] : []);
    setIsAutoBay(Boolean(defaultBay));
    setIsAutoWasher(Boolean(defaultWasher));

    setNotes('');
    setDiscountAmount('');
    setPaid(false);
    setPartialAmount('');
    setAddonQuery('');
    setAddonCategory('all');
    setShowOptions(false);
    setShowDetails(false);
    setError('');
    setCameraError('');
    setCameraMessage('');
  }, [open, initialPlateNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!cameraActive || !open) return;
    let cancelled = false;
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraError('');
      } catch {
        if (!cancelled) {
          setCameraActive(false);
          setCameraError('Caméra indisponible. Autorisez l’accès ou saisissez la plaque manuellement.');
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
        setCameraMessage(`Plaque détectée : ${normalizePlate(candidate)}.`);
        setCameraActive(false);
      } else {
        setCameraMessage('Plaque non reconnue. Rapprochez-la ou saisissez-la manuellement.');
      }
    } catch {
      setCameraMessage('Lecture indisponible. Saisissez la plaque manuellement.');
    } finally {
      setReadingPlate(false);
    }
  };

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
    setAddonIds((prev) =>
      prev.includes(serviceId) ? prev.filter((id) => id !== serviceId) : [...prev, serviceId]
    );
  };

  const toggleSupplement = (supId: string) => {
    setSupplementIds((prev) =>
      prev.includes(supId) ? prev.filter((id) => id !== supId) : [...prev, supId]
    );
  };

  const toggleWasher = (id: string) => {
    setIsAutoWasher(false);
    setWasherIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!selectedPackageId && !selectedFormulaId) {
      setError('Sélectionnez un forfait ou une formule.');
      return;
    }
    if (selectedPackage) {
      const priceInfo = resolveUnitPrice(selectedPackage, vehicleType);
      if (priceInfo.isOnQuote && toIntegerFcfa(Number(packageQuotePrice)) <= 0) {
        setError('Renseignez le montant approuvé pour ce forfait sur devis.');
        return;
      }
      if (!priceInfo.isOnQuote && !priceInfo.configured) {
        setError(`Le tarif du forfait « ${selectedPackage.name} » n’est pas configuré pour ce véhicule.`);
        return;
      }
    }
    if (!calculation.ok || calculation.subtotal <= 0) {
      setError(calculation.errors[0] ?? 'Vérifiez la sélection et les montants avant de valider.');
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
      amountPaid:
        canCollectPayment && !paid && partialAmount
          ? Math.min(calculation.netTotal, toIntegerFcfa(Number(partialAmount)))
          : undefined,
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

  const selectedBay = bays.find((b) => b.id === bayId);
  const selectedWasherNames = washers
    .filter((w) => washerIds.includes(w.id))
    .map((w) => w.fullName.split(' ')[0]);
  const optionsCount = addonIds.length + supplementIds.length;
  const startingNow = Boolean(bayId);
  const balanceDue = !canCollectPayment
    ? calculation.netTotal
    : paid
      ? 0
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
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5 sm:px-6">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                  <ReceiptText className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-bold text-slate-900 truncate">
                    Nouveau ticket
                  </h2>
                  <p className="text-xs text-slate-500 truncate">
                    {startingNow
                      ? 'Envoi direct en production'
                      : 'Ajout en file d’attente'}
                  </p>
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

            {/* Single-screen Express Form */}
            <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                {/* 1. Plaque & Véhicule */}
                <div className="space-y-3">
                  <div className="flex items-end gap-2">
                    <label className="flex-1 text-xs font-semibold text-slate-700">
                      Plaque d’immatriculation{' '}
                      <span className="font-normal text-slate-400">(optionnelle)</span>
                      <input
                        type="text"
                        value={plateNumber}
                        onChange={(event) => setPlateNumber(event.target.value)}
                        placeholder="Ex. 4821 KY 01"
                        autoFocus
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-mono text-sm font-bold uppercase outline-none focus:border-sky-600"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setCameraError('');
                        setCameraMessage('');
                        setCameraActive((active) => !active);
                      }}
                      title={cameraActive ? 'Fermer la caméra' : 'Scanner la plaque'}
                      aria-label={cameraActive ? 'Fermer la caméra' : 'Scanner la plaque'}
                      className={`inline-flex h-[42px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
                        cameraActive
                          ? 'border-rose-200 bg-rose-50 text-rose-700'
                          : 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100'
                      }`}
                    >
                      {cameraActive ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
                      <span className="hidden sm:inline">{cameraActive ? 'Arrêter' : 'Scanner'}</span>
                    </button>
                  </div>

                  {cameraError && (
                    <p role="alert" className="text-xs text-rose-700">
                      {cameraError}
                    </p>
                  )}
                  {cameraMessage && (
                    <p aria-live="polite" className="text-xs text-slate-600">
                      {cameraMessage}
                    </p>
                  )}
                  {cameraActive && (
                    <div className="overflow-hidden rounded-xl bg-slate-950">
                      <video
                        ref={videoRef}
                        muted
                        playsInline
                        className="aspect-video w-full object-cover"
                      />
                      <button
                        type="button"
                        disabled={readingPlate}
                        onClick={() => void capturePlate()}
                        className="m-2 inline-flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs font-bold text-slate-900 disabled:opacity-50"
                      >
                        <Camera className="h-4 w-4" />
                        {readingPlate ? 'Lecture…' : 'Capturer et lire'}
                      </button>
                    </div>
                  )}

                  <div>
                    <p className="mb-1.5 text-xs font-semibold text-slate-700">Type de véhicule</p>
                    <div
                      className={`grid gap-1.5 ${
                        activeVehicleCategories.length <= 3
                          ? 'grid-cols-3'
                          : activeVehicleCategories.length === 4
                            ? 'grid-cols-2 sm:grid-cols-4'
                            : 'grid-cols-3 sm:grid-cols-6'
                      }`}
                    >
                      {activeVehicleCategories.map((category) => {
                        const active = vehicleType === category.id;
                        return (
                          <button
                            key={category.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setVehicleType(category.id)}
                            className={`rounded-xl border px-2 py-2 text-center text-xs font-bold transition-colors ${
                              active
                                ? 'border-sky-600 bg-sky-50 text-sky-900'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <span className="block truncate">{category.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* 2. Forfait / Formule */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-slate-700">Forfait ou formule</p>
                    <span className="text-[0.6875rem] text-slate-500">
                      ~{formatDuration(calculation.estimatedMinutes)}
                    </span>
                  </div>

                  {activePackages.length > 0 && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {activePackages.map((pkg) => {
                        const availability = evaluatePackageAvailability(
                          pkg,
                          vehicleType,
                          activeServices,
                          equipments
                        );
                        const priceInfo = resolveUnitPrice(pkg, vehicleType);
                        const active = selectedPackageId === pkg.id;
                        const compatibleIncluded = pkg.serviceIds
                          .map((id) => activeServices.find((s) => s.id === id))
                          .filter(
                            (s): s is NonNullable<typeof s> =>
                              Boolean(s) && getServiceCompatibilityStatus(s!, vehicleType) !== 'no'
                          );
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
                            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                              active
                                ? 'border-sky-600 bg-sky-50'
                                : availability.selectable && !unconfiguredPrice
                                  ? 'border-slate-200 bg-white hover:bg-slate-50'
                                  : 'cursor-not-allowed border-slate-100 bg-slate-50 opacity-60'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-xs font-bold text-slate-900">
                                  {pkg.name}
                                </span>
                                <span
                                  className={`shrink-0 rounded px-1.5 py-0.5 text-[0.5625rem] font-bold uppercase ${TIER_BADGES[pkg.tier]}`}
                                >
                                  {pkg.tier}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[0.625rem] text-slate-500">
                                {compatibleIncluded.length} prest. · ~{formatDuration(pkg.estimatedMinutes)}
                              </p>
                              {!availability.selectable && (
                                <p className="mt-0.5 inline-flex items-center gap-1 text-[0.625rem] font-semibold text-rose-700">
                                  {availability.blockedBy.length > 0 ? (
                                    <Wrench className="h-3 w-3" />
                                  ) : (
                                    <Lock className="h-3 w-3" />
                                  )}
                                  {availability.reason}
                                </p>
                              )}
                            </div>
                            <span
                              className={`shrink-0 font-mono text-xs font-extrabold tabular-nums ${
                                unconfiguredPrice ? 'text-amber-700' : 'text-slate-900'
                              }`}
                            >
                              {priceInfo.isOnQuote
                                ? 'Devis'
                                : unconfiguredPrice
                                  ? 'À config.'
                                  : formatFCFA(priceInfo.amount)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {selectedPackage && resolveUnitPrice(selectedPackage, vehicleType).isOnQuote && (
                    <label className="block rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                      Montant du forfait sur devis (FCFA) *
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
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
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
                            className={`flex items-center justify-between gap-1.5 rounded-xl border px-2.5 py-2 text-left text-xs ${
                              active
                                ? 'border-sky-600 bg-sky-50 text-sky-950'
                                : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                            }`}
                          >
                            <span className="truncate font-semibold">{formula.name}</span>
                            <span className="shrink-0 font-mono text-[0.6875rem] font-bold tabular-nums">
                              {formatFCFA(itemPrice)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 3. Production immédiate (Baie & Laveur) */}
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-900">
                      <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                      Production immédiate
                    </span>
                    <span className="text-[0.6875rem] font-semibold text-emerald-800">
                      {selectedBay
                        ? `→ ${selectedBay.name}${
                            selectedWasherNames.length > 0
                              ? ` · Laveur : ${selectedWasherNames.join(', ')}`
                              : ''
                          }`
                        : '→ File d’attente'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="text-[0.6875rem] font-semibold text-slate-700">
                      <span className="flex items-center gap-1.5">
                        Baie de lavage
                        {isAutoBay && selectedBay && (
                          <span className="rounded bg-emerald-200/80 px-1.5 py-0.5 text-[0.5625rem] font-bold uppercase text-emerald-900">
                            Auto
                          </span>
                        )}
                      </span>
                      <select
                        value={bayId}
                        onChange={(event) => {
                          setIsAutoBay(false);
                          setBayId(event.target.value);
                        }}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-emerald-600"
                      >
                        <option value="">Mettre en file d’attente</option>
                        {freeBays.map((bay) => (
                          <option key={bay.id} value={bay.id}>
                            {bay.name} (Libre)
                          </option>
                        ))}
                      </select>
                    </label>

                    <div>
                      <p className="flex items-center gap-1.5 text-[0.6875rem] font-semibold text-slate-700">
                        Laveur(s) affecté(s)
                        {isAutoWasher && washerIds.length > 0 && (
                          <span className="rounded bg-emerald-200/80 px-1.5 py-0.5 text-[0.5625rem] font-bold uppercase text-emerald-900">
                            Auto
                          </span>
                        )}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {washers.map((washer) => {
                          const selected = washerIds.includes(washer.id);
                          const firstName = washer.fullName.split(' ')[0];
                          return (
                            <button
                              key={washer.id}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => toggleWasher(washer.id)}
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                selected
                                  ? 'border-emerald-600 bg-emerald-600 text-white'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  selected
                                    ? 'bg-white'
                                    : washer.status === 'disponible'
                                      ? 'bg-emerald-500'
                                      : 'bg-amber-500'
                                }`}
                              />
                              {firstName}
                            </button>
                          );
                        })}
                        {washers.length === 0 && (
                          <span className="text-[0.6875rem] text-slate-500">
                            Aucun laveur enregistré.
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 4. Client & Paiement rapide */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-700">
                    Client <span className="font-normal text-slate-400">(optionnel)</span>
                    <input
                      type="text"
                      value={clientName}
                      onChange={(event) => setClientName(event.target.value)}
                      placeholder="Client comptoir"
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-sky-600"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Téléphone <span className="font-normal text-slate-400">(optionnel)</span>
                    <input
                      type="tel"
                      value={clientPhone}
                      onChange={(event) => setClientPhone(event.target.value)}
                      placeholder="+225 07 00 00 00 00"
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-sky-600"
                    />
                  </label>
                </div>

                {canCollectPayment && (
                  <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1.5">
                    <button
                      type="button"
                      aria-pressed={!paid}
                      onClick={() => setPaid(false)}
                      className={`flex-1 rounded-lg py-2 text-xs font-bold transition-colors ${
                        !paid ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      À payer après
                    </button>
                    <button
                      type="button"
                      aria-pressed={paid}
                      onClick={() => setPaid(true)}
                      className={`flex-1 rounded-lg py-2 text-xs font-bold transition-colors ${
                        paid ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      Encaissé maintenant
                    </button>
                  </div>
                )}

                {/* Collapsible optional sections */}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    aria-expanded={showOptions}
                    onClick={() => setShowOptions((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Options & suppléments
                    {optionsCount > 0 && (
                      <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[0.625rem] font-bold text-sky-800">
                        {optionsCount}
                      </span>
                    )}
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${showOptions ? 'rotate-180' : ''}`}
                    />
                  </button>
                  <button
                    type="button"
                    aria-expanded={showDetails}
                    onClick={() => setShowDetails((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Détails, remise & acompte
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${showDetails ? 'rotate-180' : ''}`}
                    />
                  </button>
                </div>

                {showOptions && (
                  <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                    <div>
                      <div className="mb-2 flex flex-wrap gap-2">
                        <input
                          type="search"
                          value={addonQuery}
                          onChange={(event) => setAddonQuery(event.target.value)}
                          placeholder="Rechercher une option…"
                          aria-label="Rechercher une option"
                          className="min-w-[140px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-sky-600"
                        />
                        <select
                          value={addonCategory}
                          onChange={(event) => setAddonCategory(event.target.value)}
                          aria-label="Filtrer par catégorie d’option"
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-sky-600"
                        >
                          <option value="all">Toutes catégories</option>
                          {addonCategories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                        {visibleAddons.map((service) => {
                          const availability = evaluateServiceAvailability(
                            service,
                            vehicleType,
                            equipments,
                            includedServiceIds
                          );
                          if (!availability.compatible) return null;
                          const priceInfo = resolveUnitPrice(service, vehicleType);
                          const checked = addonIds.includes(service.id);
                          const qty = addonQuantities[service.id] ?? 1;

                          if (availability.includedInPackage) {
                            return (
                              <div
                                key={service.id}
                                className="flex items-center justify-between rounded-xl border border-emerald-100 bg-emerald-50/50 px-3 py-1.5 text-xs"
                              >
                                <span className="flex items-center gap-2 font-medium text-emerald-900">
                                  <Check className="h-3.5 w-3.5" />
                                  {service.name}
                                </span>
                                <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[0.625rem] font-bold text-emerald-800">
                                  Inclus
                                </span>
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
                              <label
                                className={`flex items-center justify-between gap-2 ${
                                  availability.selectable ? 'cursor-pointer' : 'cursor-not-allowed'
                                }`}
                              >
                                <span className="flex min-w-0 items-center gap-2">
                                  <input
                                    type="checkbox"
                                    disabled={!availability.selectable}
                                    checked={checked}
                                    onChange={() => toggleAddon(service.id)}
                                  />
                                  <span className="min-w-0">
                                    <span className="block truncate font-semibold text-slate-900">
                                      {service.name}
                                    </span>
                                    <span className="block text-[0.625rem] text-slate-500">
                                      {service.category}
                                      {!availability.selectable && availability.reason
                                        ? ` · ${availability.reason}`
                                        : ''}
                                    </span>
                                  </span>
                                </span>
                                <span className="shrink-0 font-mono font-bold tabular-nums text-slate-800">
                                  {priceInfo.isOnQuote ? 'Sur devis' : formatFCFA(priceInfo.amount)}
                                </span>
                              </label>
                              {checked && service.pricingMode === 'by_quantity' && (
                                <div className="mt-2 flex items-center gap-2 pl-6">
                                  <span className="text-[0.6875rem] text-slate-600">
                                    Quantité ({service.unitLabel || 'unité'}) :
                                  </span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={100}
                                    value={qty}
                                    onChange={(event) =>
                                      setAddonQuantities((prev) => ({
                                        ...prev,
                                        [service.id]: Math.max(
                                          1,
                                          Math.min(100, Math.round(Number(event.target.value) || 1))
                                        ),
                                      }))
                                    }
                                    className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                                  />
                                </div>
                              )}
                              {checked && priceInfo.isOnQuote && (
                                <div className="mt-2 flex items-center gap-2 pl-6">
                                  <span className="text-[0.6875rem] font-semibold text-amber-800">
                                    Devis (FCFA) :
                                  </span>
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
                        <p className="mb-1.5 text-[0.6875rem] font-semibold text-slate-600">
                          Suppléments
                        </p>
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {activeSupplements.map((sup) => {
                            const amount = resolveSupplementAmount(sup, vehicleType);
                            const checked = supplementIds.includes(sup.id);
                            return (
                              <label
                                key={sup.id}
                                className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                                  checked
                                    ? 'border-amber-400 bg-amber-50'
                                    : 'border-slate-200 bg-white hover:bg-slate-50'
                                }`}
                              >
                                <span className="flex min-w-0 items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleSupplement(sup.id)}
                                  />
                                  <span className="truncate font-semibold text-slate-900">
                                    {sup.name}
                                  </span>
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

                {showDetails && (
                  <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <label className="text-[0.6875rem] font-semibold text-slate-600">
                        Marque
                        <input
                          type="text"
                          value={brand}
                          onChange={(event) => setBrand(event.target.value)}
                          placeholder="Toyota"
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </label>
                      <label className="text-[0.6875rem] font-semibold text-slate-600">
                        Modèle
                        <input
                          type="text"
                          value={model}
                          onChange={(event) => setModel(event.target.value)}
                          placeholder="Rav4"
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </label>
                      <label className="text-[0.6875rem] font-semibold text-slate-600">
                        Salissure
                        <select
                          value={dirtLevel}
                          onChange={(event) => setDirtLevel(event.target.value as VehicleDirtLevel)}
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
                        >
                          {DIRT_LEVELS.map((lvl) => (
                            <option key={lvl.value} value={lvl.value}>
                              {lvl.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="text-[0.6875rem] font-semibold text-slate-600">
                        Places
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

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {canApplyDiscounts && (
                        <label className="text-[0.6875rem] font-semibold text-slate-600">
                          Remise commerciale (FCFA)
                          <input
                            type="number"
                            min={0}
                            step={100}
                            value={discountAmount}
                            onChange={(event) => setDiscountAmount(event.target.value)}
                            placeholder="0"
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                          />
                        </label>
                      )}
                      {canCollectPayment && !paid && (
                        <label className="text-[0.6875rem] font-semibold text-slate-600">
                          Acompte versé (FCFA)
                          <input
                            type="number"
                            min={0}
                            step={100}
                            value={partialAmount}
                            onChange={(event) => setPartialAmount(event.target.value)}
                            placeholder="0"
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                          />
                        </label>
                      )}
                    </div>

                    <label className="block text-[0.6875rem] font-semibold text-slate-600">
                      Notes atelier
                      <input
                        type="text"
                        value={notes}
                        onChange={(event) => setNotes(event.target.value)}
                        placeholder="Ex. Insister sur les jantes, tapis très sales…"
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </label>
                    {canCollectPayment && !paid && partialAmount && (
                      <p className="text-[0.6875rem] font-semibold text-slate-600">
                        Solde restant : <span className="font-mono text-slate-900">{formatFCFA(balanceDue)}</span>
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Sticky Footer */}
              <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/80 px-5 py-3.5 sm:px-6">
                <div className="min-w-0">
                  <p className="text-[0.625rem] font-semibold uppercase tracking-wide text-slate-500">
                    Total net
                  </p>
                  <p className="font-display text-xl font-extrabold tabular-nums text-slate-950 leading-tight">
                    {formatFCFA(calculation.netTotal)}
                  </p>
                </div>
                <button
                  type="submit"
                  className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white shadow-sm transition-colors ${
                    startingNow
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-sky-700 hover:bg-sky-800'
                  }`}
                >
                  {startingNow ? (
                    <>
                      <Play className="h-4 w-4 fill-current" />
                      <span>Lancer en lavage</span>
                    </>
                  ) : (
                    <>
                      <Clock className="h-4 w-4" />
                      <span>Ajouter en attente</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
