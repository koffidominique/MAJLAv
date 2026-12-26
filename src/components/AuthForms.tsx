import { type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Eye,
  EyeOff,
  MailCheck,
  KeyRound,
  ArrowLeft,
  Loader2,
} from 'lucide-react';
import {
  MOTION_EASE,
  MOTION_SPRING,
} from './MotionPrimitives';
import { CI_CITIES_COMMUNES, PLAN_LIST } from '../constants';
import { EmailAvatar } from './EmailAvatar';
import { emailSchema } from '../lib/validation/schemas';
import type { AuthResult } from './AuthScreen';

type Setter<T> = (value: T) => void;
type SwitchMode = (next: 'login' | 'register' | 'forgot') => void;
type AuthScreenPropsOnResend = (email: string) => Promise<AuthResult> | AuthResult;

/**
 * Sections du formulaire d'authentification, extraites textuellement de
 * AuthScreen (ternaire confirm/login/register/forgot) — l'état et les
 * handlers restent dans AuthScreen ; zéro changement fonctionnel.
 */
export interface AuthConfirmBoxProps {
  resending: boolean,
  onResendVerification?: AuthScreenPropsOnResend,
  resendConfirmation: () => Promise<void>,
  switchMode: SwitchMode
}

export function AuthConfirmBox({
  resending,
  onResendVerification,
  resendConfirmation,
  switchMode,
}: AuthConfirmBoxProps) {
  return (
                  <motion.div
                    key="confirm-box"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    className="mt-5 space-y-4 text-center py-4"
                  >
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-100 text-sky-700">
                      <MailCheck className="h-7 w-7" />
                    </div>
                    <p className="text-sm text-slate-700 leading-relaxed">
                      Dès que votre adresse est vérifiée, revenez vous connecter pour lancer l’assistant de configuration de votre station.
                    </p>
                    {onResendVerification && (
                      <button
                        type="button"
                        disabled={resending}
                        onClick={() => void resendConfirmation()}
                        className="w-full min-h-[46px] rounded-xl border border-sky-300 px-4 py-3 text-sm font-bold text-sky-800 disabled:opacity-50"
                      >
                        {resending ? 'Envoi en cours…' : 'Renvoyer le lien de confirmation'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="w-full min-h-[46px] btn-primary-elevated rounded-xl px-4 py-3 text-sm font-bold text-white"
                    >
                      Aller à la connexion
                    </button>
                  </motion.div>
  );
}

export interface AuthLoginFormProps {
  email: string,
  setEmail: Setter<string>,
  password: string,
  setPassword: Setter<string>,
  showPassword: boolean,
  setShowPassword: Dispatch<SetStateAction<boolean>>,
  setResetEmail: Setter<string>,
  submitting: boolean,
  handleLoginSubmit: (e: FormEvent) => Promise<void>,
  switchMode: SwitchMode
}

export function AuthLoginForm({
  email,
  setEmail,
  password,
  setPassword,
  showPassword,
  setShowPassword,
  setResetEmail,
  submitting,
  handleLoginSubmit,
  switchMode,
}: AuthLoginFormProps) {
  return (
                  <motion.form
                    key="login-form"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.24, ease: MOTION_EASE }}
                    onSubmit={handleLoginSubmit}
                    className="mt-5 space-y-4"
                  >
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Adresse e-mail
                      </label>
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="ex. seydou@etoilelavage.ci"
                        className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-sky-600 focus:ring-4 focus:ring-sky-500/15"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-semibold text-slate-700">
                          Mot de passe
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setResetEmail(email);
                            switchMode('forgot');
                          }}
                          className="text-xs font-semibold text-sky-700 hover:underline"
                        >
                          Mot de passe oublié ?
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Votre mot de passe"
                          className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white pl-3.5 pr-11 py-2.5 text-sm text-slate-900 outline-none focus:border-sky-600 focus:ring-4 focus:ring-sky-500/15"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label="Afficher ou masquer le mot de passe"
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 hover:text-slate-700"
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    <motion.button
                      type="submit"
                      disabled={submitting}
                      whileHover={{ scale: 1.015, y: -1 }}
                      whileTap={{ scale: 0.97 }}
                      transition={MOTION_SPRING}
                      className="w-full min-h-[48px] btn-primary-elevated inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
                    >
                      {submitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          Se connecter
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </motion.button>

                    <p className="text-center text-xs text-slate-600 pt-1">
                      Pas encore de compte ?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('register')}
                        className="font-bold text-sky-700 hover:underline"
                      >
                        Inscrire ma station
                      </button>
                    </p>
                  </motion.form>
  );
}

export interface AuthRegisterFormProps {
  fullName: string,
  setFullName: Setter<string>,
  regEmail: string,
  setRegEmail: Setter<string>,
  phone: string,
  setPhone: Setter<string>,
  city: string,
  setCity: Setter<string>,
  regPassword: string,
  setRegPassword: Setter<string>,
  regPasswordConfirm: string,
  setRegPasswordConfirm: Setter<string>,
  showRegPassword: boolean,
  setShowRegPassword: Dispatch<SetStateAction<boolean>>,
  requestedPlan: 'free_trial',
  setRequestedPlan: Setter<'free_trial'>,
  submitting: boolean,
  handleRegisterSubmit: (e: FormEvent) => Promise<void>
}

export function AuthRegisterForm({
  fullName,
  setFullName,
  regEmail,
  setRegEmail,
  phone,
  setPhone,
  city,
  setCity,
  regPassword,
  setRegPassword,
  regPasswordConfirm,
  setRegPasswordConfirm,
  showRegPassword,
  setShowRegPassword,
  requestedPlan,
  setRequestedPlan,
  submitting,
  handleRegisterSubmit,
}: AuthRegisterFormProps) {
  return (
                  <motion.form
                    key="register-form"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.24, ease: MOTION_EASE }}
                    onSubmit={handleRegisterSubmit}
                    className="mt-5 space-y-3.5"
                  >
                    <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                      <EmailAvatar
                        email={regEmail}
                        name={fullName}
                        size={96}
                        className="h-11 w-11 shrink-0 rounded-full border border-slate-200 bg-white object-cover"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800">Avatar de votre compte</p>
                        <p className="mt-0.5 text-[0.6875rem] leading-snug text-slate-500">
                          {emailSchema.safeParse(regEmail).success
                            ? 'Votre avatar Gravatar sera associé à cette adresse e-mail.'
                            : 'Saisissez une adresse e-mail valide pour charger votre avatar.'}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Nom complet *
                        </label>
                        <input
                          type="text"
                          required
                          autoComplete="name"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Ex. Kouamé Olivier"
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-sky-600 focus:ring-4 focus:ring-sky-500/15"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Téléphone CI *
                        </label>
                        <input
                          type="tel"
                          required
                          autoComplete="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+225 07 00 00 00 00"
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-sky-600 focus:ring-4 focus:ring-sky-500/15"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          E-mail *
                        </label>
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)}
                          placeholder="contact@station.ci"
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-sky-600 focus:ring-4 focus:ring-sky-500/15"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Ville
                        </label>
                        <select
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600"
                        >
                          {CI_CITIES_COMMUNES.map((c) => (
                            <option key={c.city} value={c.city}>
                              {c.city}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Mot de passe *
                        </label>
                        <div className="relative">
                          <input
                            type={showRegPassword ? 'text' : 'password'}
                            required
                            autoComplete="new-password"
                            value={regPassword}
                            onChange={(e) => setRegPassword(e.target.value)}
                            placeholder="Min. 6 caractères"
                            className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-3.5 pr-10 py-2 text-sm outline-none focus:border-sky-600"
                          />
                          <button
                            type="button"
                            onClick={() => setShowRegPassword((v) => !v)}
                            aria-label="Afficher le mot de passe"
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:text-slate-700"
                          >
                            {showRegPassword ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Confirmer *
                        </label>
                        <input
                          type={showRegPassword ? 'text' : 'password'}
                          required
                          autoComplete="new-password"
                          value={regPasswordConfirm}
                          onChange={(e) => setRegPasswordConfirm(e.target.value)}
                          placeholder="Répéter le mot de passe"
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-sky-600"
                        />
                      </div>
                    </div>

                    {/* Compact Plan Selector Cards */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Formule souhaitée
                      </label>
                      <div role="group" aria-label="Formule souhaitée" className="grid grid-cols-3 gap-2">
                        {PLAN_LIST.map((p) => {
                          const available = p.id === 'free_trial';
                          const selected = requestedPlan === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              disabled={!available}
                              aria-pressed={selected}
                              aria-label={available ? p.name : `${p.name} : indisponible à l’inscription`}
                              onClick={() => {
                                if (p.id === 'free_trial') setRequestedPlan(p.id);
                              }}
                              className={`rounded-xl border p-2.5 text-left transition-all min-h-[60px] ${
                                selected
                                  ? 'border-sky-600 bg-sky-50 ring-2 ring-sky-500/20'
                                  : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400'
                              }`}
                            >
                              <p className={`text-[0.6875rem] font-extrabold truncate ${available ? 'text-slate-900' : 'text-slate-500 dark:text-slate-400'}`}>
                                {p.name.replace('Professionnel', 'Pro').replace('Essai Gratuit', 'Essai 5j')}
                              </p>
                              <p className={`mt-0.5 font-mono text-[0.625rem] font-bold tabular-nums ${available ? 'text-sky-700' : 'text-slate-500 dark:text-slate-400'}`}>
                                {p.priceMonthly === 0 ? '0 F' : `${(p.priceMonthly / 1000).toFixed(0)}k F`}
                              </p>
                              {!available && (
                                <p className="mt-0.5 text-[0.5625rem] font-semibold leading-tight">Indisponible</p>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <motion.button
                      type="submit"
                      disabled={submitting}
                      whileHover={{ scale: 1.015, y: -1 }}
                      whileTap={{ scale: 0.97 }}
                      transition={MOTION_SPRING}
                      className="w-full min-h-[48px] btn-primary-elevated inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
                    >
                      {submitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          Créer mon compte & configurer
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </motion.button>
                  </motion.form>
  );
}

export interface AuthForgotFormProps {
  resetEmail: string,
  setResetEmail: Setter<string>,
  submitting: boolean,
  handleForgotSubmit: (e: FormEvent) => Promise<void>,
  switchMode: SwitchMode
}

export function AuthForgotForm({
  resetEmail,
  setResetEmail,
  submitting,
  handleForgotSubmit,
  switchMode,
}: AuthForgotFormProps) {
  return (
                  <motion.form
                    key="forgot-form"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.24, ease: MOTION_EASE }}
                    onSubmit={handleForgotSubmit}
                    className="mt-5 space-y-4"
                  >
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Adresse e-mail du compte
                      </label>
                      <input
                        type="email"
                        required
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        placeholder="contact@station.ci"
                        className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-sky-600 focus:ring-4 focus:ring-sky-500/15"
                      />
                    </div>
                    <motion.button
                      type="submit"
                      disabled={submitting}
                      whileTap={{ scale: 0.97 }}
                      className="w-full min-h-[48px] btn-primary-elevated inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
                    >
                      {submitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          <KeyRound className="h-4 w-4" />
                          Envoyer le lien sécurisé
                        </>
                      )}
                    </motion.button>
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 py-2"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Retour à la connexion
                    </button>
                  </motion.form>
  );
}
