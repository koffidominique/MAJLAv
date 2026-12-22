import { useState, type FormEvent } from 'react';
import { CheckCircle2, Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import type { ERPDatabase, ManagerInvite, UserAccount } from '../types';
import { emailSchema, passwordChangeSchema } from '../lib/validation/schemas';
import { isManagerInviteExpired } from '../utils/p1';

interface Props {
  token: string;
  db: ERPDatabase;
  currentUser: UserAccount | null;
  supabaseConfigured: boolean;
  initialError?: string | null;
  onRequestMagicLink: (email: string) => Promise<void>;
  onAcceptRemote: (password: string) => Promise<void>;
  onAcceptLocal: (invite: ManagerInvite) => void;
  onBack: () => void;
}

export function ManagerInviteView({
  token,
  db,
  currentUser,
  supabaseConfigured,
  initialError = null,
  onRequestMagicLink,
  onAcceptRemote,
  onAcceptLocal,
  onBack,
}: Props) {
  const invite = db.managerInvites.find((item) => item.inviteToken === token);
  const station = db.stations.find((item) => item.id === invite?.stationId);
  const expired = isManagerInviteExpired(invite);
  const [email, setEmail] = useState(currentUser?.email ?? invite?.email ?? '');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(initialError ?? '');

  const requestLink = async (event: FormEvent) => {
    event.preventDefault();
    const emailValidation = emailSchema.safeParse(email);
    if (!emailValidation.success) {
      setError(emailValidation.error.issues[0]?.message ?? 'Adresse e-mail invalide.');
      return;
    }
    setLoading(true);
    setError('');
    setMessage('');
    try {
      await onRequestMagicLink(email.trim());
      setMessage('Si cette adresse est invitée, un magic link vient d’être envoyé. Ouvrez-le pour créer votre mot de passe.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Envoi impossible.');
    } finally {
      setLoading(false);
    }
  };

  const acceptRemote = async (event: FormEvent) => {
    event.preventDefault();
    if (!invite) {
      setError('L’invitation est encore en synchronisation. Réessayez dans un instant.');
      return;
    }
    setError('');
    setMessage('');
    const passwordValidation = passwordChangeSchema.safeParse({ password, confirmation });
    if (!passwordValidation.success) {
      setError(passwordValidation.error.issues[0]?.message ?? 'Mots de passe invalides.');
      return;
    }
    setLoading(true);
    try {
      // The password is sent only to Supabase Auth. It is never written to the
      // local ERP database or to the invitation record.
      await onAcceptRemote(password);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Acceptation impossible.');
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 p-4">
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl">
        <div className="flex items-center gap-3"><div className="rounded-xl bg-sky-100 p-3 text-sky-700"><ShieldCheck className="h-6 w-6" /></div><div><h1 className="font-display text-xl font-extrabold text-slate-900">Invitation gérant LavePro CI</h1><p className="text-xs text-slate-500">Rejoindre {station?.name ?? 'la station'} et être rattaché automatiquement</p></div></div>
        {invite?.status === 'revoked' ? <p className="mt-6 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">Cette invitation a été révoquée. Contactez le propriétaire de la station.</p> : invite?.status === 'accepted' ? <p className="mt-6 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-700">Cette invitation a déjà été acceptée. Vous pouvez retourner à LavePro.</p> : expired ? <p className="mt-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Cette invitation a expiré. Demandez une nouvelle invitation à la station.</p> : (
          <>
            <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-sm font-bold text-slate-900">{invite?.email ?? currentUser?.email ?? 'Invitation à valider'}</p>
              <p className="mt-1 text-xs text-slate-600">Rôle : {invite?.role === 'cashier' ? 'Caissier' : 'Gérant'} · Station : {station?.name ?? 'rattachée après acceptation'}</p>
              <div className="mt-3 grid grid-cols-2 gap-2 text-[0.6875rem] text-slate-600">
                <span>Supprimer tickets : {invite?.permissions?.canDeleteTickets ? 'oui' : 'non'}</span>
                <span>Bénéfices : {invite?.permissions?.canViewProfit ? 'visibles' : 'masqués'}</span>
                <span>Tarifs : {invite?.permissions?.canManagePricing ? 'modifiables' : 'lecture seule'}</span>
                <span>Clôture Z : {invite?.permissions?.canCloseCash ? 'autorisée' : 'interdite'}</span>
              </div>
            </div>
            {message && <p className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-700"><CheckCircle2 className="h-4 w-4" />{message}</p>}
            {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</p>}

            {!supabaseConfigured ? (
              invite ? <><button type="button" onClick={() => onAcceptLocal(invite)} className="mt-5 w-full rounded-xl bg-sky-700 px-4 py-3 text-sm font-bold text-white">Rejoindre en mode local hors ligne</button><p className="mt-3 text-center text-[0.6875rem] text-slate-500">Acceptation locale sur cet appareil, sans mot de passe stocké.</p></> : <p className="mt-5 rounded-xl bg-amber-50 p-4 text-xs text-amber-800">Cet appareil ne contient pas l’invitation. Ouvrez le lien sur l’appareil de la station ou synchronisez le socle local.</p>
            ) : currentUser ? (
              <form onSubmit={acceptRemote} className="mt-5 space-y-3">
                {!invite && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">Synchronisation de l’invitation en cours. Le bouton sera actif dès que les données de la station seront disponibles.</p>}
                <p className="rounded-xl bg-sky-50 p-3 text-xs leading-relaxed text-sky-800">Votre compte est authentifié. Créez votre mot de passe Supabase, puis acceptez l’invitation pour être rattaché à <strong>{station?.name ?? 'la station'}</strong>.</p>
                <label className="block text-xs font-semibold text-slate-700">Nouveau mot de passe<div className="relative mt-1"><input type={showPassword ? 'text' : 'password'} required minLength={6} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 pr-11 text-sm outline-none focus:border-sky-600" /><button type="button" onClick={() => setShowPassword((value) => !value)} aria-label="Afficher le mot de passe" className="absolute right-2 top-2 rounded-lg p-1.5 text-slate-400">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div></label>
                <label className="block text-xs font-semibold text-slate-700">Confirmer le mot de passe<input type={showPassword ? 'text' : 'password'} required minLength={6} autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-sky-600" /></label>
                <button type="submit" disabled={loading || !invite} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50"><Lock className="h-4 w-4" />{loading ? 'Acceptation…' : 'Créer le mot de passe et rejoindre la station'}</button>
              </form>
            ) : (
              <form onSubmit={requestLink} className="mt-5">
                <label className="block text-xs font-semibold text-slate-700">Email invité<input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" /></label>
                <button type="submit" disabled={loading || !email.trim()} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50"><Mail className="h-4 w-4" />{loading ? 'Envoi…' : 'Recevoir un magic link'}</button>
                <p className="mt-2 flex items-center gap-1 text-[0.6875rem] text-slate-500"><Lock className="h-3.5 w-3.5" />Le mot de passe sera créé après validation du magic link, jamais stocké localement.</p>
              </form>
            )}
          </>
        )}
        <button type="button" onClick={onBack} className="mt-5 w-full text-center text-xs font-semibold text-slate-500 hover:text-slate-800">Retour à LavePro</button>
      </div>
    </div>
  );
}
