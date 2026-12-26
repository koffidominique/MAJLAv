import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Building2,
  CarFront,
  Users,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Loader2,
  Droplets,
  LogOut,
} from 'lucide-react';
import type { Bay, PaymentMethod, PlanId, UserAccount } from '../types';
import { CI_CITIES_COMMUNES, PLANS, CASH_ONLY_PAYMENTS } from '../constants';
import { isSupabaseConfigured } from '../lib/supabase';
import { MOTION_EASE } from './MotionPrimitives';
import { StationStep, BaysStep, TeamStep, PaymentStep } from './OnboardingSteps';
import { PracticalGuideButton } from './guide/PracticalGuideButton';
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
  const [managerPhone] = useState('');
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
        const opt = BAY_TYPE_OPTIONS.find((o) => o.value === type) ?? BAY_TYPE_OPTIONS[0]!;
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
            <p className="text-[0.6875rem] text-slate-500 mt-0.5">
              Étape {step} sur {STEPS.length} · {isSupabaseConfigured ? 'Synchro cloud' : 'Sauvegarde locale'}
            </p>
          </div>
        </div>
        <PracticalGuideButton guideId="onboarding" />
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
        <div className="mb-5 flex items-center justify-center gap-1.5 text-[0.6875rem] font-bold">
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
                <span className="text-[0.6875rem] font-bold leading-tight">{s.title}</span>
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
              <StationStep
                key="step-1"
                stationName={stationName}
                setStationName={setStationName}
                city={city}
                handleCityChange={handleCityChange}
                commune={commune}
                setCommune={setCommune}
                communes={communes}
                stationPhone={stationPhone}
                setStationPhone={setStationPhone}
                openingHours={openingHours}
                setOpeningHours={setOpeningHours}
                managerName={managerName}
                setManagerName={setManagerName}
                commissionRate={commissionRate}
                setCommissionRate={setCommissionRate}
                user={user}
              />
            )}

            {step === 2 && (
              <BaysStep
                key="step-2"
                bayCount={bayCount}
                handleBayCountChange={handleBayCountChange}
                bayCountOptions={bayCountOptions}
                bayTypeList={bayTypeList}
                bayTypeOptions={BAY_TYPE_OPTIONS}
                updateBayType={updateBayType}
                plan={plan}
              />
            )}

            {step === 3 && (
              <TeamStep
                key="step-3"
                washers={washers}
                wName={wName}
                setWName={setWName}
                wPhone={wPhone}
                setWPhone={setWPhone}
                wSpecialty={wSpecialty}
                setWSpecialty={setWSpecialty}
                addWasher={addWasher}
                removeWasher={removeWasher}
                maxWashersAllowed={maxWashersAllowed}
                plan={plan}
              />
            )}

            {step === 4 && (
              <PaymentStep
                key="step-4"
                stationName={stationName}
                city={city}
                commune={commune}
                bayCount={bayCount}
                washers={washers}
                payMethod={payMethod}
                setPayMethod={setPayMethod}
                payRef={payRef}
                setPayRef={setPayRef}
                user={user}
                plan={plan}
                isFreeTrialOnboarding={isFreeTrialOnboarding}
              />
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
