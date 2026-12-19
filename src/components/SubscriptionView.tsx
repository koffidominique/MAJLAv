import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { Check, Clock, Send, CheckCircle2, AlertCircle, Building2, Plus } from 'lucide-react';
import { MOTION_SPRING } from './MotionPrimitives';
import type { PaymentMethod, PlanId, Station, SubscriptionRequest, UserAccount } from '../types';
import { CI_CITIES_COMMUNES, PAYMENT_METHODS, PLANS, PLAN_LIST } from '../constants';
import { formatDateShort, formatFCFA, formatTrialCountdown, getPaymentLabel } from '../utils/format';

interface Props {
  user: UserAccount;
  stations: Station[];
  requests: SubscriptionRequest[];
  nowMs: number;
  onSubmitRequest: (requestedPlan: PlanId, paymentMethod: PaymentMethod, paymentReference: string) => void;
  onAddStation: (data: { name: string; city: string; commune: string; phone: string }) => void;
}

export function SubscriptionView({
  user,
  stations,
  requests,
  nowMs,
  onSubmitRequest,
  onAddStation,
}: Props) {
  const [selectedPlan, setSelectedPlan] = useState<PlanId>(user.plan === 'free_trial' ? 'starter' : 'pro');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('wave');
  const [paymentRef, setPaymentRef] = useState('');
  const [showRequestForm, setShowRequestForm] = useState(false);

  const [showAddStation, setShowAddStation] = useState(false);
  const [stName, setStName] = useState('');
  const [stCity, setStCity] = useState('Abidjan');
  const [stCommune, setStCommune] = useState('Cocody');
  const [stPhone, setStPhone] = useState(user.phone);

  const currentPlan = PLANS[user.plan];
  const countdown = formatTrialCountdown(user.trialEndsAt, nowMs);
  const canAddStation = stations.length < currentPlan.maxStations;
  const currentCommunes =
    CI_CITIES_COMMUNES.find((c) => c.city === stCity)?.communes ?? ['Centre'];

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!paymentRef.trim()) return;
    onSubmitRequest(selectedPlan, paymentMethod, paymentRef.trim().toUpperCase());
    setPaymentRef('');
    setShowRequestForm(false);
  };

  const handleCreateStation = (e: FormEvent) => {
    e.preventDefault();
    if (!stName.trim() || !canAddStation) return;
    onAddStation({
      name: stName.trim(),
      city: stCity,
      commune: stCommune,
      phone: stPhone.trim(),
    });
    setStName('');
    setShowAddStation(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900">
            Mon abonnement & mes stations
          </h1>
          <p className="text-sm text-slate-600">
            Plan actuel : <span className="font-semibold text-slate-900">{currentPlan.name}</span>
            {' · '}
            {stations.length} / {currentPlan.maxStations} station{currentPlan.maxStations > 1 ? 's' : ''}
          </p>
        </div>
        {canAddStation && (
          <button
            type="button"
            onClick={() => setShowAddStation((v) => !v)}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Ajouter une station
          </button>
        )}
      </div>

      {/* Add Station Form (Pro multi-station) */}
      {showAddStation && canAddStation && (
        <form onSubmit={handleCreateStation} className="bg-white border border-sky-200 rounded-xl p-5 animate-slide-up">
          <div className="flex items-center gap-2 mb-3">
            <Building2 className="h-4 w-4 text-sky-700" />
            <h2 className="font-display text-sm font-bold text-slate-900">Nouvelle station de lavage</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="text"
              required
              value={stName}
              onChange={(e) => setStName(e.target.value)}
              placeholder="Nom de la station"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-600"
            />
            <select
              value={stCity}
              onChange={(e) => {
                const next = e.target.value;
                setStCity(next);
                setStCommune(CI_CITIES_COMMUNES.find((c) => c.city === next)?.communes[0] ?? 'Centre');
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none"
            >
              {CI_CITIES_COMMUNES.map((c) => (
                <option key={c.city} value={c.city}>
                  {c.city}
                </option>
              ))}
            </select>
            <select
              value={stCommune}
              onChange={(e) => setStCommune(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none"
            >
              {currentCommunes.map((cm) => (
                <option key={cm} value={cm}>
                  {cm}
                </option>
              ))}
            </select>
            <input
              type="tel"
              required
              value={stPhone}
              onChange={(e) => setStPhone(e.target.value)}
              placeholder="+225..."
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none"
            />
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddStation(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="rounded-lg bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-800"
            >
              Créer la station
            </button>
          </div>
        </form>
      )}

      {/* Trial timer card */}
      {user.plan === 'free_trial' && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-amber-800">Période d’essai chronométrée (5 jours)</p>
              <p className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                {countdown.expired ? 'Essai expiré' : countdown.label}
              </p>
            </div>
          </div>
          <p className="text-xs text-amber-900 max-w-sm">
            Choisissez l’offre Starter (10 000 FCFA) ou Professionnel (25 000 FCFA) ci-dessous et soumettez votre référence de paiement pour activation rapide de votre compte.
          </p>
        </div>
      )}

      {/* Plans Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
        {PLAN_LIST.map((plan) => {
          const isCurrent = user.plan === plan.id;
          const isPro = plan.id === 'pro';
          return (
            <motion.div
              key={plan.id}
              whileHover={{ y: -6, scale: 1.015 }}
              transition={MOTION_SPRING}
              className={`flex flex-col rounded-3xl p-6 ${
                isCurrent
                  ? 'surface-elevated-sky ring-2 ring-sky-600/80'
                  : isPro
                    ? 'surface-obsidian text-white surface-elevated-interactive'
                    : 'surface-elevated surface-elevated-interactive text-slate-900'
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-display text-lg font-bold">{plan.name}</h2>
                {isCurrent && (
                  <span className="text-xs font-semibold text-sky-700">Plan actif</span>
                )}
                {!isCurrent && isPro && (
                  <span className="text-xs font-medium text-amber-300">Complet</span>
                )}
              </div>
              <p className={`mt-1 text-xs ${!isCurrent && isPro ? 'text-slate-300' : 'text-slate-500'}`}>
                {plan.tagline}
              </p>
              <div className="mt-4 pb-4 border-b border-current/10">
                <span className="font-display text-2xl font-extrabold tabular-nums">
                  {plan.priceMonthly === 0 ? '0 FCFA' : formatFCFA(plan.priceMonthly)}
                </span>
                <span className={`ml-1 text-xs ${!isCurrent && isPro ? 'text-slate-300' : 'text-slate-500'}`}>
                  {plan.priceMonthly === 0 ? '/ 5 jours' : '/ mois'}
                </span>
              </div>
              <ul className="mt-4 space-y-2 flex-1">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-xs">
                    <Check
                      className={`h-4 w-4 shrink-0 mt-0.5 ${
                        !isCurrent && isPro ? 'text-amber-300' : 'text-sky-700'
                      }`}
                    />
                    <span className={!isCurrent && isPro ? 'text-slate-100' : 'text-slate-700'}>
                      {f}
                    </span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                disabled={isCurrent || plan.id === 'free_trial'}
                onClick={() => {
                  setSelectedPlan(plan.id);
                  setShowRequestForm(true);
                }}
                className={`mt-5 w-full rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                  !isCurrent && isPro
                    ? 'bg-white text-slate-900 hover:bg-slate-100'
                    : 'bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                {isCurrent
                  ? 'Votre formule actuelle'
                  : plan.id === 'free_trial'
                    ? 'Inclus à l’inscription'
                    : `Demander ${plan.name}`}
              </button>
            </motion.div>
          );
        })}
      </div>

      {/* Upgrade Request Form */}
      {showRequestForm && (
        <form onSubmit={handleSubmit} className="bg-white border border-sky-200 rounded-xl p-6 animate-slide-up">
          <h3 className="font-display text-base font-bold text-slate-900">
            Demande de validation · Plan {PLANS[selectedPlan].name} ({formatFCFA(PLANS[selectedPlan].priceMonthly)})
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Envoyez votre règlement via Wave, Orange Money, MTN MoMo ou Moov Money puis indiquez la référence. Notre équipe activera votre compte rapidement.
          </p>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Moyen de paiement</label>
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
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Référence de transaction *
              </label>
              <input
                type="text"
                required
                value={paymentRef}
                onChange={(e) => setPaymentRef(e.target.value)}
                placeholder="Ex. WV-CI-904512 ou OM-225-338810"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase outline-none focus:border-sky-600"
              />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowRequestForm(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-800"
            >
              <Send className="h-3.5 w-3.5" />
              Envoyer la demande
            </button>
          </div>
        </form>
      )}

      {/* Request History */}
      <section className="surface-elevated rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="font-display text-base font-bold text-slate-900">
            Historique de vos demandes de souscription
          </h2>
        </div>
        <div className="divide-y divide-slate-100">
          {requests.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Aucune demande envoyée pour le moment.
            </div>
          ) : (
            requests.map((req) => (
              <div key={req.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Passage vers {PLANS[req.requestedPlan].name} ·{' '}
                    <span className="font-mono text-xs tabular-nums">{formatFCFA(req.amount)}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {getPaymentLabel(req.paymentMethod)} · Réf. {req.paymentReference} ·{' '}
                    {formatDateShort(req.createdAt)}
                  </p>
                  {req.adminNote && (
                    <p className="mt-1 text-xs text-slate-600 italic">Note admin : {req.adminNote}</p>
                  )}
                </div>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold ${
                    req.status === 'approved'
                      ? 'text-emerald-700'
                      : req.status === 'rejected'
                        ? 'text-red-600'
                        : 'text-amber-700'
                  }`}
                >
                  {req.status === 'approved' && <CheckCircle2 className="h-3.5 w-3.5" />}
                  {req.status === 'pending' && <Clock className="h-3.5 w-3.5" />}
                  {req.status === 'rejected' && <AlertCircle className="h-3.5 w-3.5" />}
                  {req.status === 'approved'
                    ? 'Validée'
                    : req.status === 'rejected'
                      ? 'Refusée'
                      : 'En attente de validation'}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
