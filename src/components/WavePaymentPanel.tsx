import { useState } from 'react';
import { CheckCircle2, Clock, ExternalLink, Lock, Send } from 'lucide-react';
import { PLANS } from '../constants';
import type { PaymentIntent, PlanId, UserAccount } from '../types';
import { formatFCFA } from '../utils/format';

interface Props {
  user: UserAccount;
  paymentIntents: PaymentIntent[];
  onCheckout: (plan: Extract<PlanId, 'starter' | 'pro'>) => Promise<string>;
  cashOnly?: boolean;
  selectedOffer?: Extract<PlanId, 'starter' | 'pro'>;
  onSelectOffer?: (plan: Extract<PlanId, 'starter' | 'pro'>) => void;
  onRequestCash?: (plan: Extract<PlanId, 'starter' | 'pro'>) => void;
}

export function WavePaymentPanel({ user, paymentIntents, onCheckout, cashOnly = false, selectedOffer, onSelectOffer, onRequestCash }: Props) {
  const [internalPlan, setInternalPlan] = useState<Extract<PlanId, 'starter' | 'pro'>>(
    user.plan === 'pro' ? 'starter' : 'pro'
  );
  const plan = selectedOffer ?? internalPlan;
  const choosePlan = (next: Extract<PlanId, 'starter' | 'pro'>) => {
    setInternalPlan(next);
    onSelectOffer?.(next);
  };
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [launchUrl, setLaunchUrl] = useState('');
  const intents = paymentIntents
    .filter((intent) => intent.userId === user.id)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .slice(0, 6);

  const checkout = async () => {
    setLoading(true);
    setError('');
    setLaunchUrl('');
    try {
      setLaunchUrl(await onCheckout(plan));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Paiement Wave indisponible.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section id="wave-checkout" className="rounded-2xl border border-sky-200 bg-sky-50 p-5 scroll-mt-20">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="font-display text-lg font-bold text-sky-950">{cashOnly ? 'Paiements · espèces' : 'Abonnement automatisé · Wave Business'}</h2><p className="mt-1 max-w-2xl text-xs text-sky-800">{cashOnly ? 'Les paiements sont acceptés en espèces au comptoir pour le moment. Le Checkout Wave est désactivé.' : 'Créez un Checkout Wave sécurisé. L’activation Starter/Pro est effectuée par le webhook signé, jamais par un simple clic.'}</p></div>
        <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[0.6875rem] font-bold text-sky-700"><Lock className="h-3.5 w-3.5" />{cashOnly ? 'Mode espèces' : 'Clés serveur uniquement'}</span>
      </div>
      {!cashOnly && (
        <>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="text-xs font-semibold text-sky-900">Offre<select value={plan} onChange={(e) => choosePlan(e.target.value as 'starter' | 'pro')} className="mt-1 block min-w-48 rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs font-normal"><option value="starter">Starter · {formatFCFA(PLANS.starter.priceMonthly)}/mois</option><option value="pro">Professionnel · {formatFCFA(PLANS.pro.priceMonthly)}/mois</option></select></label>
        <button type="button" disabled={loading || plan === user.plan} onClick={() => void checkout()} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-sky-800 disabled:opacity-50"><Send className="h-4 w-4" />{loading ? 'Création du Checkout…' : `Payer avec Wave · ${formatFCFA(PLANS[plan].priceMonthly)}`}</button>
        {launchUrl && <a href={launchUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-bold text-white">Ouvrir le paiement Wave<ExternalLink className="h-3.5 w-3.5" /></a>}
      </div>
      {plan === user.plan && <p className="mt-2 text-xs text-sky-700">Vous êtes déjà sur cette offre. Choisissez l’autre offre pour la renouveler ou la changer.</p>}
      {error && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">{error} Une demande serveur peut rester en attente ; aucune activation automatique n’a été effectuée.</p>}
      {launchUrl && <p className="mt-3 text-xs text-emerald-700">Checkout créé. Le plan sera activé après confirmation Wave par webhook.</p>}
        </>
      )}
      {cashOnly && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-white/80 p-4">
          <p className="text-sm font-bold text-emerald-950">Offre sélectionnée : {PLANS[plan].name}</p>
          <p className="mt-1 text-xs leading-relaxed text-emerald-800">
            Confirmez votre choix pour envoyer la demande au webmaster. Le paiement en espèces est encaissé au comptoir ;
            l’activation attend ensuite la référence à 10 chiffres dans l’onglet Abonnement.
          </p>
          <button
            type="button"
            disabled={plan === user.plan || !onRequestCash}
            onClick={() => onRequestCash?.(plan)}
            className="mt-3 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            Confirmer la souscription en espèces
          </button>
          {plan === user.plan && <p className="mt-2 text-xs text-emerald-700">Vous êtes déjà sur cette offre.</p>}
        </div>
      )}
      <div className="mt-4 border-t border-sky-200 pt-3">
        <h3 className="text-xs font-bold text-sky-950">{cashOnly ? 'Paiements Wave historiques' : 'Paiements récents'}</h3>
        {intents.length === 0 ? <p className="mt-2 text-xs text-sky-700">Aucun paiement enregistré.</p> : <div className="mt-2 space-y-2">{intents.map((intent) => <div key={intent.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/70 px-3 py-2 text-xs"><div><p className="font-mono text-[0.6875rem] text-slate-600">{intent.reference} · {PLANS[intent.plan]?.name ?? intent.plan}</p><p className="text-slate-500">{formatFCFA(intent.amount)} · {new Date(intent.startedAt).toLocaleString('fr-FR')}</p></div><span className={`inline-flex items-center gap-1 font-semibold ${intent.status === 'succeeded' ? 'text-emerald-700' : intent.status === 'failed' ? 'text-rose-700' : 'text-amber-700'}`}>{intent.status === 'succeeded' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}{intent.status === 'succeeded' ? 'Payé · webhook validé' : intent.status === 'failed' ? 'Échec' : intent.status === 'expired' ? 'Expiré' : 'En attente Wave'}</span></div>)}</div>}
      </div>
    </section>
  );
}
