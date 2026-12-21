import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Droplets,
  ArrowRight,
  Check,
  Building2,
  UserCheck,
  Clock,
  AlertCircle,
  MailCheck,
  Database,
} from 'lucide-react';
import type { PlanId, UserAccount } from '../types';
import { HERO_STATION_IMAGE, PLAN_LIST } from '../constants';
import { formatFCFA } from '../utils/format';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  ElevatedCard,
  MOTION_EASE,
  MOTION_SPRING,
  StaggerGrid,
  StaggerItem,
} from './MotionPrimitives';
import { PWAInstallButton } from './PWAInstallButton';
import { AuthConfirmBox, AuthForgotForm, AuthLoginForm, AuthRegisterForm } from './AuthForms';
import { getAuthRoute, getRequestedPlan } from '../lib/publicRoutes';
import { emailSchema, loginSchema, registerSchema } from '../lib/validation/schemas';
import { useOptionalAppRouter } from '../router';

export interface RegisterPayload {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  city: string;
  requestedPlan: PlanId;
}

export interface AuthResult {
  ok: boolean;
  error?: string;
  needsEmailConfirmation?: boolean;
}

interface Props {
  users: UserAccount[];
  initialMode?: 'login' | 'register';
  onLogin: (email: string, password: string) => Promise<AuthResult> | AuthResult;
  onQuickLogin: (userId: string) => void;
  onRegister: (payload: RegisterPayload) => Promise<AuthResult> | AuthResult;
  onForgotPassword: (email: string) => Promise<AuthResult> | AuthResult;
  onResendVerification?: (email: string) => Promise<AuthResult> | AuthResult;
  allowDemo?: boolean;
  initialError?: string | null;
}

export function AuthScreen({
  users,
  initialMode = 'register',
  onLogin,
  onQuickLogin,
  onRegister,
  onForgotPassword,
  onResendVerification,
  allowDemo = false,
  initialError = null,
}: Props) {
  const router = useOptionalAppRouter();
  const routerHash = router?.location.hash;
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [phone, setPhone] = useState('+225 07 ');
  const [city, setCity] = useState('Abidjan');
  const [regPassword, setRegPassword] = useState('');
  const [regPasswordConfirm, setRegPasswordConfirm] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [requestedPlan, setRequestedPlan] = useState<PlanId>(() =>
    routerHash ? getRequestedPlan(routerHash) : 'free_trial'
  );

  const [resetEmail, setResetEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [awaitingEmailConfirm, setAwaitingEmailConfirm] = useState(false);

  // The router owns deep links; no component installs a competing hash listener.
  useEffect(() => {
    if (!router) return;
    const authRoute = getAuthRoute(routerHash ?? '');
    if (authRoute === 'register') {
      setMode('register');
      setRequestedPlan(getRequestedPlan(routerHash ?? ''));
    } else if (authRoute === 'login') {
      setMode('login');
    }
  }, [router, routerHash]);

  const resendConfirmation = async () => {
    if (!onResendVerification || !regEmail.trim()) return;
    setResending(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const result = await onResendVerification(regEmail.trim());
      if (!result.ok) setError(result.error ?? 'Impossible de renvoyer le lien.');
      else setSuccessMsg(`Un nouveau lien de confirmation a été envoyé à ${regEmail.trim().toLowerCase()}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Impossible de renvoyer le lien.');
    } finally {
      setResending(false);
    }
  };

  const switchMode = (next: 'login' | 'register' | 'forgot') => {
    setMode(next);
    setError(null);
    setSuccessMsg(null);
    setAwaitingEmailConfirm(false);
    if (next === 'login' || next === 'register') {
      router?.navigate(`/${next}`);
    }
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    const validation = loginSchema.safeParse({ email, password });
    if (!validation.success) {
      setError(validation.error.issues[0]?.message ?? 'Identifiants invalides.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await onLogin(email, password);
      if (!res.ok) setError(res.error ?? 'Identifiants invalides.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    const validation = registerSchema.safeParse({
      fullName,
      email: regEmail,
      phone,
      password: regPassword,
      confirmPassword: regPasswordConfirm,
      city,
      requestedPlan,
    });
    if (!validation.success) {
      setError(validation.error.issues[0]?.message ?? 'Vérifiez les informations du formulaire.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await onRegister({
        fullName,
        email: regEmail,
        phone,
        password: regPassword,
        city,
        requestedPlan,
      });
      if (!res.ok) {
        setError(res.error ?? 'Impossible de créer le compte.');
      } else if (res.needsEmailConfirmation) {
        setAwaitingEmailConfirm(true);
        setSuccessMsg(
          `Un lien de confirmation vient d’être envoyé à ${regEmail.trim().toLowerCase()}. Cliquez dessus puis connectez-vous pour démarrer la configuration de votre station.`
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    const validation = emailSchema.safeParse(resetEmail);
    if (!validation.success) {
      setError(validation.error.issues[0]?.message ?? 'Adresse e-mail invalide.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await onForgotPassword(resetEmail);
      if (!res.ok) {
        setError(res.error ?? 'Impossible d’envoyer le lien de réinitialisation.');
      } else {
        setSuccessMsg(
          `Si un compte existe pour ${resetEmail.trim().toLowerCase()}, un e-mail de réinitialisation vient d’être envoyé.`
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const demoAccounts = allowDemo
    ? users
        .filter((user) => user.role === 'owner')
        .slice(0, 3)
        .map((user, index) => ({
          id: user.id,
          label: PLAN_LIST.find((plan) => plan.id === user.plan)?.name ?? 'Compte démo',
          detail: `${user.fullName} · ${user.email}`,
          icon: [Building2, UserCheck, Clock][index] ?? Building2,
          accent:
            index === 0
              ? 'text-sky-700 bg-sky-100/90'
              : index === 1
                ? 'text-emerald-700 bg-emerald-100/90'
                : 'text-amber-700 bg-amber-100/90',
        }))
    : [];

  return (
    <div className="min-h-screen canvas-futuristic text-slate-900 flex flex-col">
      {/* Mobile-first Glass Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-4 px-4 sm:px-6 py-3.5 pt-safe surface-glass">
        <button
          type="button"
          onClick={() => switchMode('login')}
          className="font-display text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 flex items-center gap-2"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-slate-900 to-sky-700 text-sky-300 shadow-md">
            <Droplets className="h-4 w-4" />
          </span>
          LavePro CI
        </button>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <button type="button" onClick={() => document.getElementById('plans')?.scrollIntoView({ behavior: 'smooth' })} className="hover:text-sky-700 transition-colors whitespace-nowrap">
            Plans & Tarifs
          </button>
          <a href="#/" className="hover:text-sky-700 transition-colors whitespace-nowrap">
            Vitrine
          </a>
          {allowDemo && (
            <button type="button" onClick={() => document.getElementById('acces-rapide')?.scrollIntoView({ behavior: 'smooth' })} className="hover:text-sky-700 transition-colors whitespace-nowrap">
              Espaces démo
            </button>
          )}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton variant="header" compact />
          <motion.button
            type="button"
            whileHover={{ scale: 1.03, y: -1 }}
            whileTap={{ scale: 0.96 }}
            transition={MOTION_SPRING}
            onClick={() => switchMode(mode === 'register' ? 'login' : 'register')}
            className="btn-dark-elevated px-3.5 sm:px-4 py-2 min-h-[38px] text-xs font-bold text-white rounded-xl whitespace-nowrap shrink-0"
          >
            {mode === 'register' ? 'Se connecter' : 'Créer un compte'}
          </motion.button>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-6xl px-3.5 py-6 sm:px-6 sm:py-10 space-y-10 pb-safe">
        {/* Hero Auth Card + Showcase */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42, ease: MOTION_EASE }}
            className="lg:col-span-5 surface-elevated rounded-3xl p-5 sm:p-8 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-700">
                  <Droplets className="h-4 w-4 shrink-0" />
                  <span>Côte d’Ivoire · Mobile-first</span>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                  <Database className="h-3 w-3 text-emerald-600" />
                  {isSupabaseConfigured ? 'Supabase Auth' : 'Supabase Auth requis'}
                </span>
              </div>

              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 leading-tight [text-wrap:balance]">
                {mode === 'login'
                  ? 'Connexion à votre station'
                  : mode === 'register'
                    ? 'Inscription en 1 minute'
                    : 'Mot de passe oublié'}
              </h1>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                {mode === 'login'
                  ? 'Pilotez vos baies, tickets, clients fidèles et encaissements Wave / Orange Money.'
                  : mode === 'register'
                    ? 'Créez votre compte puis configurez votre station pas à pas grâce à notre assistant.'
                    : 'Entrez votre e-mail pour recevoir un lien sécurisé de réinitialisation.'}
              </p>

              {/* 3-step Workflow Indicator */}
              {mode !== 'forgot' && (
                <div className="mt-4 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2 py-1 text-white shadow-sm whitespace-nowrap">
                    1. Inscription
                  </span>
                  <ArrowRight className="h-3 w-3 text-slate-400 shrink-0" />
                  <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-slate-600 whitespace-nowrap">
                    2. Onboarding
                  </span>
                  <ArrowRight className="h-3 w-3 text-slate-400 shrink-0" />
                  <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-slate-500 whitespace-nowrap">
                    3. Tableau de bord
                  </span>
                </div>
              )}

              {/* Segmented Switcher */}
              {mode !== 'forgot' && (
                <div className="mt-4 grid grid-cols-2 gap-1 rounded-2xl bg-slate-200/75 p-1 relative">
                  {(['register', 'login'] as const).map((tab) => {
                    const active = mode === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => switchMode(tab)}
                        className={`relative z-10 rounded-xl py-2.5 min-h-[42px] text-xs font-bold transition-colors whitespace-nowrap ${
                          active ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="auth-mode-pill"
                            transition={MOTION_SPRING}
                            className="absolute inset-0 -z-10 rounded-xl bg-white shadow-md border border-slate-200/80"
                          />
                        )}
                        {tab === 'register' ? 'Inscription' : 'Connexion'}
                      </button>
                    );
                  })}
                </div>
              )}

              <AnimatePresence mode="wait">
                {error && (
                  <motion.div
                    key="err"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className="mt-4 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </motion.div>
                )}

                {successMsg && (
                  <motion.div
                    key="ok"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-3 text-xs font-medium text-emerald-800"
                  >
                    <MailCheck className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{successMsg}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence mode="wait">
                {awaitingEmailConfirm ? (
                  <AuthConfirmBox
                    key="confirm-box"
                    resending={resending}
                    onResendVerification={onResendVerification}
                    resendConfirmation={resendConfirmation}
                    switchMode={switchMode}
                  />
                ) : mode === 'login' ? (
                  <AuthLoginForm
                    key="login-form"
                    email={email}
                    setEmail={setEmail}
                    password={password}
                    setPassword={setPassword}
                    showPassword={showPassword}
                    setShowPassword={setShowPassword}
                    setResetEmail={setResetEmail}
                    submitting={submitting}
                    handleLoginSubmit={handleLoginSubmit}
                    switchMode={switchMode}
                  />
                ) : mode === 'register' ? (
                  <AuthRegisterForm
                    key="register-form"
                    fullName={fullName}
                    setFullName={setFullName}
                    regEmail={regEmail}
                    setRegEmail={setRegEmail}
                    phone={phone}
                    setPhone={setPhone}
                    city={city}
                    setCity={setCity}
                    regPassword={regPassword}
                    setRegPassword={setRegPassword}
                    regPasswordConfirm={regPasswordConfirm}
                    setRegPasswordConfirm={setRegPasswordConfirm}
                    showRegPassword={showRegPassword}
                    setShowRegPassword={setShowRegPassword}
                    requestedPlan={requestedPlan}
                    setRequestedPlan={setRequestedPlan}
                    submitting={submitting}
                    handleRegisterSubmit={handleRegisterSubmit}
                  />
                ) : (
                  <AuthForgotForm
                    key="forgot-form"
                    resetEmail={resetEmail}
                    setResetEmail={setResetEmail}
                    submitting={submitting}
                    handleForgotSubmit={handleForgotSubmit}
                    switchMode={switchMode}
                  />
                )}
              </AnimatePresence>
            </div>
          </motion.div>

          {/* Right Visual Showcase */}
          <motion.div
            initial={{ opacity: 0, scale: 0.985 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.48, ease: MOTION_EASE, delay: 0.08 }}
            className="lg:col-span-7 relative rounded-3xl overflow-hidden surface-obsidian min-h-[260px] sm:min-h-[380px] group"
          >
            <img
              src={HERO_STATION_IMAGE}
              alt="Station de lavage moderne à Abidjan en Côte d'Ivoire"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/32 to-transparent flex flex-col justify-end p-5 sm:p-8">
              <p className="text-xs font-semibold text-sky-300">
                ERP mobile-first & hors ligne · Côte d’Ivoire
              </p>
              <h2 className="mt-1.5 font-display text-xl sm:text-3xl font-extrabold text-white leading-snug max-w-xl [text-wrap:balance]">
                Baies chronométrées, tickets digitaux, fidélité 10 lavages et synchronisation Supabase.
              </h2>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-200">
                <span>Wave & Orange Money</span>
                <span aria-hidden="true">·</span>
                <span>Fonctionne sans internet</span>
                <span aria-hidden="true">·</span>
                <span>Onboarding guidé</span>
              </div>
            </div>
          </motion.div>
        </section>

        {/* Quick access demo strip (development only) */}
        {allowDemo && (
        <motion.section
          id="acces-rapide"
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.38, ease: MOTION_EASE }}
          className="surface-elevated rounded-3xl p-5 sm:p-7"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <h2 className="font-display text-lg font-extrabold text-slate-900">
              Tester immédiatement les espaces démo
            </h2>
            <span className="text-xs text-slate-500">Accès direct en 1 clic</span>
          </div>
          <StaggerGrid className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {demoAccounts.map((acc) => {
              const Icon = acc.icon;
              return (
                <StaggerItem key={acc.id}>
                  <motion.button
                    type="button"
                    whileHover={{ y: -3, scale: 1.015 }}
                    whileTap={{ scale: 0.975 }}
                    transition={MOTION_SPRING}
                    onClick={() => onQuickLogin(acc.id)}
                    className="group w-full flex items-center gap-3.5 rounded-2xl surface-elevated surface-elevated-interactive p-4 text-left min-h-[72px]"
                  >
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-110 ${acc.accent}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-slate-900 group-hover:text-sky-800 truncate">
                        {acc.label}
                      </div>
                      <div className="text-xs text-slate-500 truncate">{acc.detail}</div>
                    </div>
                  </motion.button>
                </StaggerItem>
              );
            })}
          </StaggerGrid>
        </motion.section>
        )}

        {/* 3 Plans */}
        <section id="plans" className="space-y-5">
          <div>
            <h2 className="font-display text-2xl font-extrabold text-slate-900">
              Trois plans simples en FCFA
            </h2>
            <p className="text-sm text-slate-600">
              Commencez avec l’essai gratuit de 5 jours puis évoluez à votre rythme.
            </p>
          </div>
          <StaggerGrid className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
            {PLAN_LIST.map((plan) => {
              const isPro = plan.id === 'pro';
              const isStarter = plan.id === 'starter';
              return (
                <StaggerItem key={plan.id} className="flex">
                  <ElevatedCard
                    variant={isPro ? 'obsidian' : isStarter ? 'sky' : 'default'}
                    className="flex flex-col w-full rounded-3xl p-6 sm:p-7"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-display text-lg font-extrabold">{plan.name}</h3>
                      {isPro && (
                        <span className="text-xs font-semibold text-amber-300">Recommandé</span>
                      )}
                    </div>
                    <p className={`mt-1 text-xs ${isPro ? 'text-slate-300' : 'text-slate-500'}`}>
                      {plan.tagline}
                    </p>
                    <div className="mt-5 pb-5 border-b border-current/12">
                      <span className="font-display text-3xl font-extrabold tabular-nums">
                        {plan.priceMonthly === 0 ? '0 FCFA' : formatFCFA(plan.priceMonthly)}
                      </span>
                      <span
                        className={`ml-1.5 text-xs ${isPro ? 'text-slate-300' : 'text-slate-500'}`}
                      >
                        {plan.priceMonthly === 0 ? '/ 5 jours' : '/ mois'}
                      </span>
                    </div>
                    <ul className="mt-5 space-y-2.5 flex-1">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2.5 text-sm">
                          <Check
                            className={`h-4 w-4 shrink-0 mt-0.5 ${
                              isPro ? 'text-amber-300' : 'text-sky-700'
                            }`}
                          />
                          <span className={isPro ? 'text-slate-100' : 'text-slate-700'}>
                            {feat}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02, y: -1 }}
                      whileTap={{ scale: 0.965 }}
                      transition={MOTION_SPRING}
                      onClick={() => {
                        setRequestedPlan(plan.id);
                        switchMode('register');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className={`mt-6 w-full min-h-[46px] rounded-xl px-4 py-3 text-sm font-bold ${
                        isPro
                          ? 'bg-white text-slate-900 shadow-lg hover:bg-slate-100'
                          : isStarter
                            ? 'btn-primary-elevated text-white'
                            : 'btn-dark-elevated text-white'
                      }`}
                    >
                      Choisir {plan.name}
                    </motion.button>
                  </ElevatedCard>
                </StaggerItem>
              );
            })}
          </StaggerGrid>
        </section>
      </main>
    </div>
  );
}
