import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Mail, RefreshCw } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getSupabaseAuthUser } from '../store/supabaseRepository';
import { emailSchema, passwordChangeSchema } from '../lib/validation/schemas';

export interface ActionResult {
  ok: boolean;
  error?: string;
}

interface Props {
  supabaseConfigured: boolean;
  initialError?: string | null;
  onReset: (password: string) => Promise<ActionResult>;
  onRequestReset: (email: string) => Promise<ActionResult>;
  onBack: () => void;
}

export function ResetPasswordView({ supabaseConfigured, initialError = null, onReset, onRequestReset, onBack }: Props) {
  const [checking, setChecking] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(initialError ?? '');
  const [message, setMessage] = useState('');
  const redirectTimer = useRef<number | null>(null);

  // Clear any pending post-success redirect when the view unmounts.
  useEffect(() => () => {
    if (redirectTimer.current !== null) window.clearTimeout(redirectTimer.current);
  }, []);

  useEffect(() => {
    let active = true;
    const checkSession = async () => {
      if (!supabaseConfigured) {
        if (active) setChecking(false);
        return;
      }
      const user = initialError ? null : await getSupabaseAuthUser();
      if (active) {
        setHasSession(Boolean(user));
        setChecking(false);
      }
    };
    void checkSession();
    const authListener = supabase?.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      // Do not call Supabase Auth from inside its own auth callback.
      window.setTimeout(() => void checkSession(), 0);
      if (!session) {
        setHasSession(false);
        setChecking(false);
      }
    });
    return () => {
      active = false;
      authListener?.data.subscription.unsubscribe();
    };
  }, [supabaseConfigured, initialError]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    if (redirectTimer.current !== null) {
      window.clearTimeout(redirectTimer.current);
      redirectTimer.current = null;
    }
    const validation = passwordChangeSchema.safeParse({ password, confirmation });
    if (!validation.success) {
      setError(validation.error.issues[0]?.message ?? 'Mots de passe invalides.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await onReset(validation.data.password);
      if (!result.ok) setError(result.error ?? 'Impossible de modifier le mot de passe.');
      else {
        setMessage('Mot de passe mis à jour. Vous pouvez maintenant vous connecter avec votre nouveau mot de passe. Redirection vers la connexion…');
        setPassword('');
        setConfirmation('');
        // Force a fresh login with the new password: close the recovery session.
        redirectTimer.current = window.setTimeout(() => onBack(), 2500);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Impossible de modifier le mot de passe.');
    } finally {
      setSubmitting(false);
    }
  };

  const resend = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    const validation = emailSchema.safeParse(email);
    if (!validation.success) {
      setError(validation.error.issues[0]?.message ?? 'Adresse e-mail invalide.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await onRequestReset(validation.data);
      if (!result.ok) setError(result.error ?? 'Envoi impossible.');
      else setMessage(`Si un compte existe pour ${email.trim().toLowerCase()}, un nouveau lien vient d’être envoyé.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Envoi impossible.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen canvas-futuristic flex items-center justify-center p-4 text-slate-900">
      <main className="w-full max-w-md rounded-3xl surface-elevated p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-700"><KeyRound className="h-6 w-6" /></span>
          <div><h1 className="font-display text-2xl font-extrabold">Nouveau mot de passe</h1><p className="mt-1 text-xs text-slate-500">Réinitialisation sécurisée Supabase Auth</p></div>
        </div>

        {error && <div role="alert" className="mt-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
        {message && <div role="status" className="mt-5 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{message}</div>}

        {checking ? (
          <p className="mt-8 text-center text-sm text-slate-500">Vérification de la session de récupération…</p>
        ) : !supabaseConfigured ? (
          <div className="mt-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">La réinitialisation nécessite la configuration de Supabase Auth.</div>
        ) : hasSession ? (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <p className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">La session de récupération est valide. Choisissez un nouveau mot de passe.</p>
            <label className="block text-xs font-semibold text-slate-700">Nouveau mot de passe
              <div className="relative mt-1"><input type={showPassword ? 'text' : 'password'} required minLength={6} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-3 pr-11 text-sm outline-none focus:border-sky-600" /><button type="button" onClick={() => setShowPassword((value) => !value)} aria-label="Afficher le mot de passe" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div>
            </label>
            <label className="block text-xs font-semibold text-slate-700">Confirmer le mot de passe<input type={showPassword ? 'text' : 'password'} required minLength={6} autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-sky-600" /></label>
            <button type="submit" disabled={submitting} className="w-full rounded-xl bg-sky-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{submitting ? 'Mise à jour…' : 'Enregistrer le nouveau mot de passe'}</button>
          </form>
        ) : (
          <div className="mt-6 space-y-5">
            <div className="rounded-xl bg-amber-50 p-4 text-sm leading-relaxed text-amber-800">Aucune session de récupération n’est active. Ouvrez le lien reçu par e-mail ou renvoyez-le ci-dessous.</div>
            <form onSubmit={resend} className="space-y-3"><label className="block text-xs font-semibold text-slate-700">Adresse e-mail<input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-sky-600" /></label><button type="submit" disabled={submitting} className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold text-slate-700 disabled:opacity-50"><Mail className="h-4 w-4" />{submitting ? 'Envoi…' : 'Renvoyer le lien'}</button></form>
            <button type="button" onClick={() => window.location.reload()} className="inline-flex items-center gap-2 text-xs font-semibold text-sky-700"><RefreshCw className="h-3.5 w-3.5" />Vérifier à nouveau la session</button>
          </div>
        )}
        <button type="button" onClick={onBack} className="mt-6 w-full text-center text-xs font-semibold text-slate-500 hover:text-slate-800">Retour à la connexion</button>
      </main>
    </div>
  );
}
