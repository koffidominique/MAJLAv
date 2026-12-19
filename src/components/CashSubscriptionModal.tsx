import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Banknote, CheckCircle2, LockKeyhole, X } from 'lucide-react';
import { PLANS } from '../constants';
import type { UserAccount } from '../types';
import { formatFCFA } from '../utils/format';
import type { PaidPlan } from '../lib/cashSubscriptionUtils';

interface Props {
  plan: PaidPlan | null;
  user: UserAccount;
  onClose: () => void;
  onConfirm: (plan: PaidPlan) => Promise<void>;
}

export function CashSubscriptionModal({ plan, user, onClose, onConfirm }: Props) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setSubmitting(false);
  }, [plan]);

  useEffect(() => {
    if (!plan) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [plan, submitting, onClose]);

  const confirm = async () => {
    if (!plan || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(plan);
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'La demande n’a pas pu être envoyée.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {plan && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
          onClick={() => { if (!submitting) onClose(); }}
        >
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-labelledby="cash-subscription-title"
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-lg rounded-3xl border border-white/60 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="rounded-2xl bg-emerald-100 p-3 text-emerald-700"><Banknote className="h-6 w-6" /></span>
                <div>
                  <h2 id="cash-subscription-title" className="font-display text-xl font-extrabold text-slate-900">
                    Confirmer la souscription
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">Paiement en espèces au comptoir</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Fermer la confirmation"
                disabled={submitting}
                onClick={onClose}
                className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
              <p className="text-sm font-bold text-emerald-950">
                {PLANS[plan].name} · {formatFCFA(PLANS[plan].priceMonthly)}/mois
              </p>
              <p className="mt-2 text-xs leading-relaxed text-emerald-900">
                En confirmant, vous envoyez votre demande au webmaster avec les identifiants de votre compte.
                Le plan ne sera actif qu’après réception de la référence à 10 chiffres et sa saisie dans Abonnement.
              </p>
            </div>

            <dl className="mt-4 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
              <div><dt className="text-slate-500">Owner</dt><dd className="font-semibold text-slate-800">{user.fullName}</dd></div>
              <div><dt className="text-slate-500">E-mail</dt><dd className="break-all font-semibold text-slate-800">{user.email}</dd></div>
              <div><dt className="text-slate-500">Téléphone</dt><dd className="font-semibold text-slate-800">{user.phone || 'Non renseigné'}</dd></div>
              <div><dt className="text-slate-500">Ville</dt><dd className="font-semibold text-slate-800">{user.city}</dd></div>
            </dl>

            <div className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
              <p>Aucun Checkout Wave n’est utilisé. La validation reste côté serveur et le paiement en espèces est encaissé au comptoir.</p>
            </div>

            {error && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</p>}

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="min-h-[44px] rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void confirm()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                {submitting ? 'Envoi au webmaster…' : 'Confirmer ma souscription'}
              </button>
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
