import { useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Lock } from 'lucide-react';
import { passwordChangeSchema } from '../lib/validation/schemas';

interface PasswordUpdateResult {
  ok: boolean;
  error?: string;
}

interface Props {
  onUpdatePassword: (password: string) => Promise<PasswordUpdateResult>;
}

export function WebmasterPasswordSettings({ onUpdatePassword }: Props) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setMessage('');

    const validation = passwordChangeSchema.safeParse({ password, confirmation });
    if (!validation.success) {
      setError(validation.error.issues[0]?.message ?? 'Mots de passe invalides.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await onUpdatePassword(validation.data.password);
      if (!result.ok) {
        setError(result.error ?? 'Impossible de modifier le mot de passe.');
        return;
      }
      setMessage('Mot de passe mis à jour pour le compte Webmaster connecté.');
      setPassword('');
      setConfirmation('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Impossible de modifier le mot de passe.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="surface-elevated rounded-2xl p-5 sm:p-6" aria-labelledby="webmaster-password-title">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
          <KeyRound className="h-5 w-5" />
        </span>
        <div>
          <h2 id="webmaster-password-title" className="font-display text-lg font-bold text-slate-900">
            Modifier mon mot de passe
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Changez le mot de passe du compte Webmaster actuellement connecté.
          </p>
        </div>
      </div>

      <p className="mt-4 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
        Cette action concerne uniquement votre compte administrateur. Le nouveau mot de passe est transmis
        directement à Supabase Auth et n’est pas enregistré dans l’application.
      </p>

      {error && (
        <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          {message}
        </div>
      )}

      <form onSubmit={submit} className="mt-5 max-w-xl space-y-4">
        <label className="block text-xs font-semibold text-slate-700">
          Nouveau mot de passe
          <div className="relative mt-1">
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={6}
              maxLength={128}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 pr-11 text-sm font-normal outline-none focus:border-sky-600"
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 hover:text-slate-700"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </label>

        <label className="block text-xs font-semibold text-slate-700">
          Confirmer le nouveau mot de passe
          <input
            type={showPassword ? 'text' : 'password'}
            required
            minLength={6}
            maxLength={128}
            autoComplete="new-password"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-sky-600"
          />
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
        >
          <Lock className="h-4 w-4" />
          {submitting ? 'Mise à jour…' : 'Modifier le mot de passe'}
        </button>
      </form>
    </section>
  );
}
