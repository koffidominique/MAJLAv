import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, MailCheck, RefreshCw, Send } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getSupabaseAuthUser } from '../store/supabaseRepository';
import type { ActionResult } from './ResetPasswordView';
import { emailSchema } from '../lib/validation/schemas';

interface Props {
  supabaseConfigured: boolean;
  initialError?: string | null;
  initialEmail?: string;
  onVerified: (userId: string) => Promise<void> | void;
  onResend: (email: string) => Promise<ActionResult>;
  onBack: () => void;
}

export function EmailVerificationView({ supabaseConfigured, initialError = null, initialEmail = '', onVerified, onResend, onBack }: Props) {
  const [email, setEmail] = useState(initialEmail);
  const [checking, setChecking] = useState(true);
  const [verified, setVerified] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(initialError ?? '');
  const [message, setMessage] = useState('');
  const verifyingRef = useRef(false);
  const onVerifiedRef = useRef(onVerified);
  onVerifiedRef.current = onVerified;

  useEffect(() => {
    let active = true;
    const check = async () => {
      if (initialError) {
        if (active) setChecking(false);
        return;
      }
      if (!supabaseConfigured) {
        if (active) setChecking(false);
        return;
      }
      if (verifyingRef.current) return;
      const user = await getSupabaseAuthUser();
      if (!active || !user) {
        if (active) setChecking(false);
        return;
      }
      if (user.email) setEmail((current) => current || user.email || '');
      if (!user.confirmed) {
        if (active) setChecking(false);
        return;
      }
      verifyingRef.current = true;
      setVerified(true);
      setChecking(false);
      try {
        await onVerifiedRef.current(user.id);
      } catch (caught) {
        if (active) {
          setVerified(false);
          setError(caught instanceof Error ? caught.message : 'Vérification impossible.');
        }
        verifyingRef.current = false;
      }
    };
    void check();
    const interval = window.setInterval(() => void check(), 5000);
    const authListener = supabase?.auth.onAuthStateChange((_event, session) => {
      if (session) window.setTimeout(() => void check(), 0);
    });
    return () => {
      active = false;
      window.clearInterval(interval);
      authListener?.data.subscription.unsubscribe();
    };
  }, [supabaseConfigured, initialError]);

  useEffect(() => {
    if (initialEmail) setEmail(initialEmail);
  }, [initialEmail]);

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
      const result = await onResend(validation.data);
      if (!result.ok) setError(result.error ?? 'Impossible de renvoyer le lien.');
      else setMessage(`Un nouveau lien de confirmation a été demandé pour ${email.trim().toLowerCase()}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Impossible de renvoyer le lien.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen canvas-futuristic flex items-center justify-center p-4 text-slate-900">
      <main className="w-full max-w-md rounded-3xl surface-elevated p-6 sm:p-8 text-center">
        <span className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl ${verified ? 'bg-emerald-100 text-emerald-700' : 'bg-sky-100 text-sky-700'}`}>
          {verified ? <CheckCircle2 className="h-8 w-8" /> : <MailCheck className="h-8 w-8" />}
        </span>
        <h1 className="mt-5 font-display text-2xl font-extrabold">{verified ? 'E-mail vérifié' : 'Vérifiez votre adresse e-mail'}</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          {verified ? 'Votre session est confirmée. Redirection vers votre station…' : 'Cliquez sur le lien reçu dans votre e-mail. Cette page vérifie automatiquement la session Supabase.'}
        </p>
        {checking && !verified && <p className="mt-5 inline-flex items-center gap-2 text-xs text-slate-500"><RefreshCw className="h-4 w-4 animate-spin" />Vérification de la session…</p>}
        {error && <div role="alert" className="mt-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-left text-xs text-red-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
        {message && <div role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{message}</div>}

        {!verified && (
          <form onSubmit={resend} className="mt-6 space-y-3 text-left">
            <label className="block text-xs font-semibold text-slate-700">Adresse e-mail<input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-sky-600" /></label>
            <button type="submit" disabled={submitting || !supabaseConfigured} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50"><Send className="h-4 w-4" />{submitting ? 'Envoi…' : 'Renvoyer le lien de confirmation'}</button>
          </form>
        )}
        {!supabaseConfigured && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">Supabase Auth doit être configuré pour vérifier l’e-mail.</p>}
        <button type="button" onClick={onBack} className="mt-6 text-xs font-semibold text-slate-500 hover:text-slate-800">Retour à la connexion</button>
      </main>
    </div>
  );
}
