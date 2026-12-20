import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Building2,
  CarFront,
  Users,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Plus,
  Trash2,
  Sparkles,
  Loader2,
  Droplets,
  LogOut,
} from 'lucide-react';
import type { Bay, PaymentMethod, PlanId, UserAccount } from '../types';
import { CI_CITIES_COMMUNES, PAYMENT_METHODS, PLANS, CASH_ONLY_PAYMENTS, PLAN_LIST } from '../constants';
import { formatFCFA } from '../utils/format';
import { isSupabaseConfigured } from '../lib/supabase';
import { MOTION_EASE, MOTION_SPRING } from './MotionPrimitives';
import { onboardingSchema, stationSchema, washerSchema, withCiPhoneFallback } from '../lib/validation/schemas';

export interface OnboardingSubmission {
  station: {
    name: string;
    city: string;
    commune: string;
    phone: string;
    openingHours: string;
    managerName: string;
    managerPhone: string;
    commissionRate: number;
  };
  bays: Array<{
    number: number;
    name: string;
    type: Bay['type'];
    estimatedMinutes: number;
  }>;
  washers: Array<{
    fullName: string;
    phone: string;
    specialty: string;
    commissionPercent: number;
  }>;
  payment?: {
    requestedPlan: PlanId;
    paymentMethod: PaymentMethod;
    paymentReference: string;
  };
}

interface Props {
  user: UserAccount;
  onComplete: (data: OnboardingSubmission) => Promise<{ ok: boolean; error?: string }>;
  onLogout: () => void;
}

const STEPS = [
  { id: 1, title: 'Ma station', icon: Building2 },
  { id: 2, title: 'Mes baies', icon: CarFront },
  { id: 3, title: 'Mon équipe', icon: Users },
  { id: 4, title: 'Lancement', icon: Sparkles },
];

const BAY_TYPE_OPTIONS: { value: Bay['type']; label: string; minutes: number }[] = [
  { value: 'standard', label: 'Standard', minutes: 30 },
  { value: 'haute_pression', label: 'Haute pression', minutes: 25 },
  { value: 'finition', label: 'Séchage & finition', minutes: 20 },
  { value: 'moteur', label: 'Lavage moteur', minutes: 40 },
];

export function OnboardingWizard({ user, onComplete, onLogout }: Props) {
  // New owners start on the free trial. Keep existing paid owners on their
  // current plan when an older account still needs onboarding.
  const isFreeTrialOnboarding = user.role === 'owner' && user.plan === 'free_trial';
  const plan = PLANS[user.plan];
  const bayCountOptions = [2, 3, 4, 6].filter(
    (count) => plan.maxBays === -1 || count <= plan.maxBays
  );
  const isBayCountValid = (count: number) =>
    Number.isInteger(count) && count > 0 && (plan.maxBays === -1 || count <= plan.maxBays);
  const bayQuotaMessage = plan.maxBays === -1
    ? 'Le nombre de baies est invalide.'
    : `Votre plan ${plan.name} autorise ${plan.maxBays} baies maximum.`;
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1: Station details
  const defaultCity = CI_CITIES_COMMUNES.some((c) => c.city === user.city) ? user.city : 'Abidjan';
  const [stationName, setStationName] = useState('');
  const [city, setCity] = useState(defaultCity);
  const [commune, setCommune] = useState(
    CI_CITIES_COMMUNES.find((c) => c.city === defaultCity)?.communes[0] ?? 'Cocody'
  );
  const [stationPhone, setStationPhone] = useState(user.phone || '+225 07 ');
  const [openingHours, setOpeningHours] = useState('07:00 - 20:00');
  const [managerName, setManagerName] = useState('');
  const [managerPhone, setManagerPhone] = useState('');
  const [commissionRate, setCommissionRate] = useState(20);

  // Step 2: Bays configuration
  const [bayCount, setBayCount] = useState<number>(
    bayCountOptions.includes(3) ? 3 : bayCountOptions[0] ?? 1
  );
  const [bayTypeList, setBayTypeList] = useState<Bay['type'][]>([
    'haute_pression',
    'standard',
    'finition',
    'standard',
    'moteur',
    'standard',
  ]);

  // Step 3: Team (Washers)
  const maxWashersAllowed = plan.maxWashers > 0 ? plan.maxWashers : 12;
  const [washers, setWashers] = useState<
    Array<{ fullName: string; phone: string; specialty: string; commissionPercent: number }>
  >([]);
  const [wName, setWName] = useState('');
  const [wPhone, setWPhone] = useState('+225 07 ');
  const [wSpecialty, setWSpecialty] = useState('Lavage complet');

  // Step 4: Optional payment reference for paid plans
  const [payMethod, setPayMethod] = useState<PaymentMethod>(CASH_ONLY_PAYMENTS ? 'cash' : 'wave');
  const [payRef, setPayRef] = useState('');

  const communes = CI_CITIES_COMMUNES.find((c) => c.city === city)?.communes ?? ['Centre'];

  const handleCityChange = (nextCity: string) => {
    setCity(nextCity);
    const first = CI_CITIES_COMMUNES.find((c) => c.city === nextCity)?.communes[0] ?? 'Centre';
    setCommune(first);
  };

  const handleBayCountChange = (count: number) => {
    if (!isBayCountValid(count)) {
      setError(bayQuotaMessage);
      return;
    }
    setError(null);
    setBayCount(count);
    setBayTypeList((prev) => {
      const next = [...prev];
      while (next.length < count) next.push('standard');
      return next;
    });
  };

  const updateBayType = (idx: number, value: Bay['type']) => {
    setBayTypeList((prev) => {
      const next = [...prev];
      next[idx] = value;
      return next;
    });
  };

  const addWasher = () => {
    if (washers.length >= maxWashersAllowed) {
      setError(`Votre plan ${plan.name} autorise ${maxWashersAllowed} laveurs maximum.`);
      return;
    }
    const candidate = {
      fullName: wName.trim(),
      phone: wPhone.trim(),
      specialty: wSpecialty.trim(),
      commissionPercent: commissionRate,
    };
    const validation = washerSchema.safeParse(candidate);
    if (!validation.success) {
      setError(validation.error.issues[0]?.message ?? 'Informations du laveur invalides.');
      return;
    }
    setError(null);
    setWashers((prev) => [...prev, candidate]);
    setWName('');
    setWPhone('+225 07 ');
  };

  const removeWasher = (idx: number) => {
    setWashers((prev) => prev.filter((_, i) => i !== idx));
  };

  const goNext = () => {
    setError(null);
    if (step === 2 && !isBayCountValid(bayCount)) {
      setError(bayQuotaMessage);
      return;
    }
    if (step === 1) {
      const validation = stationSchema.safeParse({
        name: stationName,
        city,
        commune,
        phone: stationPhone,
        openingHours: openingHours.trim() || '07:00 - 20:00',
        managerName: managerName.trim() || user.fullName,
        managerPhone: withCiPhoneFallback(managerPhone, stationPhone),
        commissionRate,
      });
      if (!validation.success) {
        setError(validation.error.issues[0]?.message ?? 'Informations de la station invalides.');
        return;
      }
    }
    setStep((s) => Math.min(4, s + 1));
  };

  const goBack = () => {
    setError(null);
    setStep((s) => Math.max(1, s - 1));
  };

  const handleFinish = async () => {
    setError(null);
    if (!isBayCountValid(bayCount)) {
      setError(bayQuotaMessage);
      return;
    }
    setSubmitting(true);
    try {
      const builtBays = Array.from({ length: bayCount }, (_, idx) => {
        const type = bayTypeList[idx] ?? 'standard';
        const opt = BAY_TYPE_OPTIONS.find((o) => o.value === type) ?? BAY_TYPE_OPTIONS[0];
        return {
          number: idx + 1,
          name: `Baie ${idx + 1} · ${opt.label}`,
          type,
          estimatedMinutes: opt.minutes,
        };
      });

      const submission: OnboardingSubmission = {
        station: {
          name: stationName.trim(),
          city,
          commune,
          phone: stationPhone.trim(),
          openingHours: openingHours.trim() || '07:00 - 20:00',
          managerName: managerName.trim() || user.fullName,
          managerPhone: withCiPhoneFallback(managerPhone, stationPhone),
          commissionRate,
        },
        bays: builtBays,
        washers,
        payment:
          user.plan !== 'free_trial' && (CASH_ONLY_PAYMENTS || payRef.trim())
            ? {
                requestedPlan: user.plan,
                paymentMethod: CASH_ONLY_PAYMENTS ? 'cash' : payMethod,
                paymentReference: payRef.trim(),
              }
            : undefined,
      };
      const validation = onboardingSchema.safeParse(submission);
      if (!validation.success) {
        setError(validation.error.issues[0]?.message ?? 'Vérifiez les informations saisies.');
        return;
      }
      const res = await onComplete(submission);

      if (!res.ok) {
        setError(res.error ?? 'Une erreur est survenue lors de la configuration.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const progressPercent = (step / STEPS.length) * 100;

  return (
    <div className="min-h-screen canvas-futuristic text-slate-900 flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 pt-safe surface-glass">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-slate-900 to-sky-700 text-sky-300 shadow-md">
            <Droplets className="h-4 w-4" />
          </span>
          <div>
            <p className="font-display text-sm font-extrabold text-slate-900 leading-none">
              Configuration initiale
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Étape {step} sur {STEPS.length} · {isSupabaseConfigured ? 'Synchro Supabase' : 'Sauvegarde locale'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 min-h-[38px]"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Déconnexion</span>
        </button>
      </header>

      {/* Progress Strip */}
      <div className="h-1.5 w-full bg-slate-200/80">
        <motion.div
          className="h-full bg-gradient-to-r from-sky-600 to-cyan-400"
          initial={{ width: 0 }}
          animate={{ width: `${progressPercent}%` }}
          transition={{ duration: 0.35, ease: MOTION_EASE }}
        />
      </div>

      <main className="flex-1 mx-auto w-full max-w-2xl px-4 py-6 sm:py-10 pb-24">
        {/* Global 3-step workflow progress */}
        <div className="mb-5 flex items-center justify-center gap-1.5 text-[11px] font-bold">
          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-1 text-emerald-800">
            <CheckCircle2 className="h-3 w-3" />
            1. Inscription
          </span>
          <ArrowRight className="h-3 w-3 text-slate-400 shrink-0" />
          <span className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-white shadow-sm">
            2. Onboarding
          </span>
          <ArrowRight className="h-3 w-3 text-slate-400 shrink-0" />
          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-200/80 px-2.5 py-1 text-slate-500">
            3. Tableau de bord
          </span>
        </div>

        {/* Stepper Icons */}
        <div className="grid grid-cols-4 gap-2 mb-6">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const active = s.id === step;
            const done = s.id < step;
            return (
              <div
                key={s.id}
                className={`flex flex-col items-center text-center gap-1.5 ${
                  active ? 'text-sky-700' : done ? 'text-emerald-700' : 'text-slate-400'
                }`}
              >
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-2xl border transition-all ${
                    active
                      ? 'bg-sky-600 text-white border-sky-500 shadow-lg shadow-sky-600/30'
                      : done
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                        : 'bg-white text-slate-400 border-slate-200'
                  }`}
                >
                  {done ? <CheckCircle2 className="h-5 w-5" /> : <Icon className="h-5 w-5" />}
                </div>
                <span className="text-[11px] font-bold leading-tight">{s.title}</span>
              </div>
            );
          })}
        </div>

        {/* Step Content Card */}
        <div className="surface-elevated rounded-3xl p-5 sm:p-8">
          <AnimatePresence mode="wait">
            {error && (
              <motion.div
                key="onb-err"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="mb-4 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
              >
                {error}
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div
                key="step-1"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.24, ease: MOTION_EASE }}
                className="space-y-4"
              >
                <div>
                  <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                    Bienvenue, {user.fullName.split(' ')[0]} !
                  </h1>
                  <p className="mt-1 text-sm text-slate-600">
                    Renseignez les informations principales de votre station de lavage.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nom de la station *
                  </label>
                  <input
                    type="text"
                    value={stationName}
                    onChange={(e) => setStationName(e.target.value)}
                    placeholder="Ex. Prestige Auto Angré"
                    className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-sky-600 focus:ring-4 focus:ring-sky-500/15"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Ville</label>
                    <select
                      value={city}
                      onChange={(e) => handleCityChange(e.target.value)}
                      className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600"
                    >
                      {CI_CITIES_COMMUNES.map((c) => (
                        <option key={c.city} value={c.city}>
                          {c.city}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Commune / Quartier
                    </label>
                    <select
                      value={commune}
                      onChange={(e) => setCommune(e.target.value)}
                      className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600"
                    >
                      {communes.map((cm) => (
                        <option key={cm} value={cm}>
                          {cm}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Téléphone station *
                    </label>
                    <input
                      type="tel"
                      value={stationPhone}
                      onChange={(e) => setStationPhone(e.target.value)}
                      placeholder="+225 07 00 00 00 00"
                      className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-sky-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Horaires d’ouverture
                    </label>
                    <input
                      type="text"
                      value={openingHours}
                      onChange={(e) => setOpeningHours(e.target.value)}
                      placeholder="07:00 - 20:00"
                      className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-sky-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nom du gérant (optionnel)
                    </label>
                    <input
                      type="text"
                      value={managerName}
                      onChange={(e) => setManagerName(e.target.value)}
                      placeholder={user.fullName}
                      className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-sky-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Commission laveurs (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      value={commissionRate}
                      onChange={(e) => setCommissionRate(Number(e.target.value) || 0)}
                      className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-sky-600 font-mono tabular-nums"
                    />
                  </div>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="step-2"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.24, ease: MOTION_EASE }}
                className="space-y-5"
              >
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                    Combien de baies avez-vous ?
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Chaque baie suivra un chronomètre en direct pendant le lavage.
                  </p>
                </div>

                <div className={`grid gap-2.5 ${bayCountOptions.length === 1 ? 'grid-cols-1' : 'grid-cols-2 sm:grid-cols-4'}`}>
                  {bayCountOptions.map((n) => {
                    const selected = bayCount === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => handleBayCountChange(n)}
                        className={`min-h-[60px] rounded-2xl border font-display text-xl font-extrabold transition-all tabular-nums ${
                          selected
                            ? 'bg-sky-600 text-white border-sky-500 shadow-lg shadow-sky-600/25'
                            : 'bg-white text-slate-800 border-slate-200 hover:border-sky-400'
                        }`}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-slate-500">
                  {plan.maxBays === -1
                    ? 'Nombre de baies illimité sur ce plan.'
                    : `Votre plan ${plan.name} autorise ${plan.maxBays} baies maximum.`}
                </p>

                <div className="space-y-2.5">
                  {Array.from({ length: bayCount }, (_, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-3"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-white font-mono text-xs font-extrabold">
                          B{idx + 1}
                        </span>
                        <span className="text-sm font-bold text-slate-800">Baie {idx + 1}</span>
                      </div>
                      <select
                        value={bayTypeList[idx] ?? 'standard'}
                        onChange={(e) => updateBayType(idx, e.target.value as Bay['type'])}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-sky-600 min-h-[40px]"
                      >
                        {BAY_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label} ({opt.minutes} min)
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="step-3"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.24, ease: MOTION_EASE }}
                className="space-y-4"
              >
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                    Ajoutez vos premiers laveurs
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Optionnel — vous pourrez aussi les enregistrer plus tard (max {maxWashersAllowed} sur le plan {plan.name}).
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={wName}
                      onChange={(e) => setWName(e.target.value)}
                      placeholder="Nom du laveur (ex. Yao Junior)"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-sky-600"
                    />
                    <input
                      type="tel"
                      value={wPhone}
                      onChange={(e) => setWPhone(e.target.value)}
                      placeholder="+225 07..."
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-sky-600"
                    />
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <select
                      value={wSpecialty}
                      onChange={(e) => setWSpecialty(e.target.value)}
                      className="flex-1 min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600"
                    >
                      <option value="Lavage complet">Lavage complet</option>
                      <option value="Haute pression">Haute pression</option>
                      <option value="Intérieur & Polish">Intérieur & Polish</option>
                      <option value="Moteur & Châssis">Moteur & Châssis</option>
                    </select>
                    <button
                      type="button"
                      onClick={addWasher}
                      className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl btn-dark-elevated px-4 py-2 text-xs font-bold text-white whitespace-nowrap"
                    >
                      <Plus className="h-4 w-4" />
                      Ajouter
                    </button>
                  </div>
                </div>

                {washers.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
                    Aucun laveur ajouté pour l’instant. Vous pouvez passer directement à l’étape suivante.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {washers.map((w, idx) => (
                      <li
                        key={`${w.fullName}-${idx}`}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">{w.fullName}</p>
                          <p className="text-xs text-slate-500 truncate">
                            {w.specialty} · {w.phone}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeWasher(idx)}
                          aria-label="Retirer"
                          className="rounded-xl p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </motion.div>
            )}

            {step === 4 && (
              <motion.div
                key="step-4"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.24, ease: MOTION_EASE }}
                className="space-y-5"
              >
                <div className="text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-600 to-cyan-500 text-white shadow-lg shadow-sky-600/30 mb-3">
                    <Sparkles className="h-7 w-7" />
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                    Tout est prêt pour démarrer !
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Nous allons créer vos baies, votre équipe et 4 tâches de suivi automatiquement.
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Station</span>
                    <span className="font-bold text-slate-900">{stationName}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Localisation</span>
                    <span className="font-semibold text-slate-800">
                      {commune}, {city}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Baies actives</span>
                    <span className="font-mono font-bold text-sky-700 tabular-nums">
                      {bayCount} baie{bayCount > 1 ? 's' : ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Laveurs enregistrés</span>
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      {washers.length}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-200 pt-2.5">
                    <span className="text-slate-500">Plan sélectionné</span>
                    <span className="font-bold text-slate-900">
                      {plan.name} {plan.priceMonthly > 0 ? `(${formatFCFA(plan.priceMonthly)}/mois)` : '(5j offerts)'}
                    </span>
                  </div>
                </div>

                {isFreeTrialOnboarding && (
                  <div className="space-y-2.5">
                    <div>
                      <p className="text-xs font-bold text-slate-800">Plan de départ</p>
                      <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                        Pour toute nouvelle inscription, le plan gratuit est obligatoire. Les autres plans pourront être choisis après l’onboarding.
                      </p>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {PLAN_LIST.map((p) => {
                        const isFree = p.id === 'free_trial';
                        return (
                          <button
                            key={p.id}
                            type="button"
                            disabled={!isFree}
                            aria-pressed={isFree}
                            aria-label={`${p.name} — ${isFree ? 'sélectionné' : 'indisponible à l’onboarding'}`}
                            title={isFree ? 'Plan gratuit sélectionné' : 'Disponible après l’onboarding'}
                            className={`min-h-[82px] rounded-xl border p-2.5 text-left transition-all ${
                              isFree
                                ? 'border-sky-600 bg-sky-50 ring-2 ring-sky-500/20'
                                : 'border-slate-200 bg-slate-100 text-slate-400 opacity-60 cursor-not-allowed'
                            }`}
                          >
                            <p className={`text-[11px] font-extrabold truncate ${isFree ? 'text-slate-900' : 'text-slate-400'}`}>
                              {p.name.replace('Professionnel', 'Pro').replace('Gratuit (Essai)', 'Gratuit')}
                            </p>
                            <p className={`mt-0.5 font-mono text-[10px] font-bold tabular-nums ${isFree ? 'text-sky-700' : 'text-slate-400'}`}>
                              {p.priceMonthly === 0 ? '0 F' : `${(p.priceMonthly / 1000).toFixed(0)}k F`}
                            </p>
                            <p className={`mt-1 text-[9px] font-bold ${isFree ? 'text-sky-700' : 'text-slate-400'}`}>
                              {isFree ? 'Sélectionné' : 'Indisponible'}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {!isFreeTrialOnboarding && user.plan !== 'free_trial' && (
                  <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 space-y-3">
                    <p className="text-xs font-bold text-slate-800">
                      {CASH_ONLY_PAYMENTS
                        ? 'Demande espèces au webmaster (facultative). Vous recevrez ensuite une référence à 10 chiffres dans Abonnement pour activer le plan.'
                        : 'Référence Mobile Money (optionnel — vous pouvez aussi payer plus tard)'}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {!CASH_ONLY_PAYMENTS && (
                        <select
                          value={payMethod}
                          onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                          className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-sky-600"
                        >
                          {PAYMENT_METHODS.filter((m) => m.id !== 'cash').map((m) => (
                            <option key={m.id} value={m.id}>{m.label}</option>
                          ))}
                        </select>
                      )}
                      <input
                        type="text"
                        value={payRef}
                        onChange={(e) => setPayRef(e.target.value)}
                        placeholder={CASH_ONLY_PAYMENTS ? 'Repère de versement au comptoir' : 'Ex. WV-482910'}
                        className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-sky-600 font-mono"
                      />
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Footer Navigation Buttons */}
          <div className="mt-7 flex items-center justify-between gap-3 pt-4 border-t border-slate-100">
            {step > 1 ? (
              <button
                type="button"
                onClick={goBack}
                className="min-h-[46px] inline-flex items-center gap-1.5 rounded-xl btn-soft-elevated px-4 py-2.5 text-sm font-bold text-slate-700"
              >
                <ArrowLeft className="h-4 w-4" />
                Retour
              </button>
            ) : (
              <span />
            )}

            {step < 4 ? (
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={goNext}
                className="min-h-[46px] inline-flex items-center gap-2 rounded-xl btn-primary-elevated px-6 py-2.5 text-sm font-bold text-white"
              >
                Continuer
                <ArrowRight className="h-4 w-4" />
              </motion.button>
            ) : (
              <motion.button
                type="button"
                disabled={submitting}
                whileTap={{ scale: 0.96 }}
                onClick={handleFinish}
                className="min-h-[48px] inline-flex items-center gap-2 rounded-xl btn-primary-elevated px-6 py-3 text-sm font-bold text-white disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Création en cours…
                  </>
                ) : (
                  <>
                    Lancer ma station
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </motion.button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
