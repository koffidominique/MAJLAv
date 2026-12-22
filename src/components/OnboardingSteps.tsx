import { motion } from 'framer-motion';
import {
  Plus,
  Trash2,
  Sparkles,
} from 'lucide-react';
import type { Bay, PaymentMethod, PlanDefinition, UserAccount } from '../types';
import { CI_CITIES_COMMUNES, PAYMENT_METHODS, CASH_ONLY_PAYMENTS, PLAN_LIST } from '../constants';
import { formatFCFA } from '../utils/format';
import { MOTION_EASE } from './MotionPrimitives';
import type { OnboardingSubmission } from './OnboardingWizard';

type Setter<T> = (value: T) => void;

/**
 * Étapes de l'onboarding (1-4), extraites textuellement d'OnboardingWizard —
 * l'état, la validation et les handlers restent dans le wizard ;
 * zéro changement fonctionnel. Les keys step-N restent sur les motion.div.
 */
export interface StationStepProps {
  stationName: string,
  setStationName: Setter<string>,
  city: string,
  handleCityChange: (nextCity: string) => void,
  commune: string,
  setCommune: Setter<string>,
  communes: string[],
  stationPhone: string,
  setStationPhone: Setter<string>,
  openingHours: string,
  setOpeningHours: Setter<string>,
  managerName: string,
  setManagerName: Setter<string>,
  commissionRate: number,
  setCommissionRate: Setter<number>,
  user: UserAccount
}

export function StationStep({
  stationName,
  setStationName,
  city,
  handleCityChange,
  commune,
  setCommune,
  communes,
  stationPhone,
  setStationPhone,
  openingHours,
  setOpeningHours,
  managerName,
  setManagerName,
  commissionRate,
  setCommissionRate,
  user,
}: StationStepProps) {
  return (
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
  );
}

export interface BaysStepProps {
  bayCount: number,
  handleBayCountChange: (count: number) => void,
  bayCountOptions: number[],
  bayTypeList: Bay['type'][],
  bayTypeOptions: { value: Bay['type']; label: string; minutes: number }[],
  updateBayType: (idx: number, value: Bay['type']) => void,
  plan: PlanDefinition
}

export function BaysStep({
  bayCount,
  handleBayCountChange,
  bayCountOptions,
  bayTypeList,
  bayTypeOptions,
  updateBayType,
  plan,
}: BaysStepProps) {
  return (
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
                        {bayTypeOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label} ({opt.minutes} min)
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </motion.div>
  );
}

export interface TeamStepProps {
  washers: OnboardingSubmission['washers'],
  wName: string,
  setWName: Setter<string>,
  wPhone: string,
  setWPhone: Setter<string>,
  wSpecialty: string,
  setWSpecialty: Setter<string>,
  addWasher: () => void,
  removeWasher: (idx: number) => void,
  maxWashersAllowed: number,
  plan: PlanDefinition
}

export function TeamStep({
  washers,
  wName,
  setWName,
  wPhone,
  setWPhone,
  wSpecialty,
  setWSpecialty,
  addWasher,
  removeWasher,
  maxWashersAllowed,
  plan,
}: TeamStepProps) {
  return (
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
  );
}

export interface PaymentStepProps {
  stationName: string,
  city: string,
  commune: string,
  bayCount: number,
  washers: OnboardingSubmission['washers'],
  payMethod: PaymentMethod,
  setPayMethod: Setter<PaymentMethod>,
  payRef: string,
  setPayRef: Setter<string>,
  user: UserAccount,
  plan: PlanDefinition,
  isFreeTrialOnboarding: boolean
}

export function PaymentStep({
  stationName,
  city,
  commune,
  bayCount,
  washers,
  payMethod,
  setPayMethod,
  payRef,
  setPayRef,
  user,
  plan,
  isFreeTrialOnboarding,
}: PaymentStepProps) {
  return (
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
                      <p className="mt-0.5 text-[0.6875rem] leading-snug text-slate-500">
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
                            <p className={`text-[0.6875rem] font-extrabold truncate ${isFree ? 'text-slate-900' : 'text-slate-400'}`}>
                              {p.name.replace('Professionnel', 'Pro').replace('Gratuit (Essai)', 'Gratuit')}
                            </p>
                            <p className={`mt-0.5 font-mono text-[0.625rem] font-bold tabular-nums ${isFree ? 'text-sky-700' : 'text-slate-400'}`}>
                              {p.priceMonthly === 0 ? '0 F' : `${(p.priceMonthly / 1000).toFixed(0)}k F`}
                            </p>
                            <p className={`mt-1 text-[0.5625rem] font-bold ${isFree ? 'text-sky-700' : 'text-slate-400'}`}>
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
  );
}
