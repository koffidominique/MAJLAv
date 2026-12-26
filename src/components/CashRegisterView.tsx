import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, Banknote, CheckCircle2, CircleDollarSign, LockKeyhole, Plus, ReceiptText, Trash2, WalletCards } from 'lucide-react';
import { PAYMENT_METHODS } from '../constants';
import type {
  CashSession,
  Expense,
  ExpenseCategory,
  ManagerPermissions,
  PaymentMethod,
  PayrollEntry,
  Station,
  WashTicket,
  Washer,
} from '../types';
import { formatFCFA, getPaymentLabel } from '../utils/format';
import { calculateCashReport } from '../utils/p1';
import { expenseSchema, fcfAmountSchema } from '../lib/validation/schemas';
import { useAlertDialog } from './ui/AlertDialogProvider';

export interface RegisterResult {
  ok: boolean;
  error?: string;
}

export type CashExpenseInput = Omit<Expense, 'id' | 'stationId' | 'createdAt' | 'updatedAt' | 'localId' | 'authorId'>;

interface Props {
  station: Station;
  stations: Station[];
  onSelectStation: (stationId: string) => void;
  cashSessions: CashSession[];
  tickets: WashTicket[];
  expenses: Expense[];
  payrollEntries: PayrollEntry[];
  washers: Washer[];
  permissions: ManagerPermissions;
  cashOnly: boolean;
  onOpen: (stationId: string, input: { openingFloat: number; notes: string }) => Promise<RegisterResult> | RegisterResult;
  onClose: (stationId: string, sessionId: string, actualByMethod: Partial<Record<PaymentMethod, number>>, notes: string) => Promise<RegisterResult> | RegisterResult;
  onAddExpense: (stationId: string, input: CashExpenseInput) => Promise<RegisterResult> | RegisterResult;
  onDeleteExpense: (expenseId: string) => void;
  onBack: () => void;
}

const EXPENSE_LABELS: Record<ExpenseCategory, string> = {
  water: 'Eau',
  electricity_cie: 'Électricité CIE',
  electricity_sodeci: 'Électricité SODECI',
  products: 'Achats produits',
  repairs: 'Réparations',
  washer_advance: 'Avance laveur',
  other: 'Autre dépense',
};

function emptyActual(): Partial<Record<PaymentMethod, number>> {
  return Object.fromEntries(PAYMENT_METHODS.map((method) => [method.id, 0]));
}

export function CashRegisterView({
  station,
  stations,
  onSelectStation,
  cashSessions,
  tickets,
  expenses,
  payrollEntries,
  washers,
  permissions,
  cashOnly,
  onOpen,
  onClose,
  onAddExpense,
  onDeleteExpense,
  onBack,
}: Props) {
  const { confirm } = useAlertDialog();
  const sessions = useMemo(
    () => cashSessions.filter((session) => session.stationId === station.id).sort((a, b) => b.openedAt.localeCompare(a.openedAt)),
    [cashSessions, station.id]
  );
  const openSession = sessions.find((session) => session.status === 'open');
  const [selectedId, setSelectedId] = useState(() => openSession?.id ?? sessions[0]?.id ?? '');
  const selected = sessions.find((session) => session.id === selectedId) ?? openSession ?? sessions[0];
  const [openingFloat, setOpeningFloat] = useState(5000);
  const [openingNotes, setOpeningNotes] = useState('');
  const [actual, setActual] = useState<Partial<Record<PaymentMethod, number>>>(emptyActual);
  const [notes, setNotes] = useState('');
  const [expenseCategory, setExpenseCategory] = useState<ExpenseCategory>('water');
  const [expenseLabel, setExpenseLabel] = useState('');
  const [expenseAmount, setExpenseAmount] = useState(1000);
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 16));
  const [expenseMethod, setExpenseMethod] = useState<PaymentMethod>('cash');
  const [expenseReceiptUrl, setExpenseReceiptUrl] = useState('');
  const [expenseWasher, setExpenseWasher] = useState('');
  const [submitting, setSubmitting] = useState('');
  const submittingRef = useRef(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const sessionSignature = sessions.map((session) => `${session.id}:${session.status}`).join('|');
  useEffect(() => {
    setSelectedId(openSession?.id ?? sessions[0]?.id ?? '');
  }, [station.id, sessionSignature]);
  useEffect(() => {
    setActual(selected ? { ...emptyActual(), ...selected.actualByMethod } : emptyActual());
    setNotes(selected?.notes ?? '');
  }, [selected?.id, selected?.status, station.id]);
  useEffect(() => {
    if (!cashOnly) return;
    setExpenseMethod('cash');
  }, [cashOnly]);

  const stationExpenses = useMemo(
    () => expenses.filter((expense) => expense.stationId === station.id).sort((a, b) => b.expenseDate.localeCompare(a.expenseDate)),
    [expenses, station.id]
  );

  const removeExpense = async (expense: Expense) => {
    const accepted = await confirm({
      title: 'Supprimer cette dépense ?',
      description: `La dépense « ${expense.label} » de ${formatFCFA(expense.amount)} sera retirée des rapports financiers. Confirmez uniquement s’il s’agit d’une saisie erronée.`,
      confirmLabel: 'Supprimer la dépense',
      cancelLabel: 'Conserver',
      variant: 'destructive',
    });
    if (accepted) onDeleteExpense(expense.id);
  };
  const report = selected ? calculateCashReport(
    { ...selected, actualByMethod: actual },
    tickets.filter((ticket) => ticket.stationId === station.id),
    stationExpenses,
    payrollEntries.filter((entry) => entry.stationId === station.id)
  ) : null;
  const canViewCash = permissions.canAccessCash || permissions.canViewProfit;
  const canOpen = permissions.canAccessCash && !openSession;
  const canClose = permissions.canCloseCash && selected?.status === 'open';
  const canAddExpense = permissions.canAccessCash;
  const money = (value: number) => canViewCash ? formatFCFA(value) : '•••';

  const run = async (key: string, action: () => Promise<RegisterResult> | RegisterResult, success: string) => {
    if (submittingRef.current) return { ok: false, error: 'Opération déjà en cours.' };
    submittingRef.current = true;
    setSubmitting(key);
    setError('');
    setMessage('');
    try {
      const result = await action();
      if (!result.ok) setError(result.error ?? 'Action impossible.');
      else setMessage(success);
      return result;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Action impossible.');
      return { ok: false, error: caught instanceof Error ? caught.message : 'Action impossible.' };
    } finally {
      submittingRef.current = false;
      setSubmitting('');
    }
  };

  const open = (event: FormEvent) => {
    event.preventDefault();
    const validation = fcfAmountSchema.safeParse(openingFloat);
    if (!validation.success) {
      setError(validation.error.issues[0]?.message ?? 'Fond de caisse invalide.');
      return;
    }
    void run('open', () => onOpen(station.id, { openingFloat: validation.data, notes: openingNotes.trim() }), 'Caisse ouverte. Les encaissements sont tracés dans cette session.');
  };

  const close = (event: FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    const sanitizedActual: Partial<Record<PaymentMethod, number>> = {};
    for (const [method, value] of Object.entries(actual)) {
      const validation = fcfAmountSchema.safeParse(value ?? 0);
      if (!validation.success) {
        setError(`Montant réel invalide pour ${getPaymentLabel(method as PaymentMethod)}.`);
        return;
      }
      sanitizedActual[method as PaymentMethod] = validation.data;
    }
    void run('close', () => onClose(station.id, selected.id, sanitizedActual, notes.trim()), 'Clôture Z validée et écart contrôlé.');
  };

  const addExpense = (event: FormEvent) => {
    event.preventDefault();
    const date = new Date(expenseDate);
    if (Number.isNaN(date.getTime())) {
      setError('Renseignez une date valide.');
      return;
    }
    const validation = expenseSchema.safeParse({
      category: expenseCategory,
      label: expenseLabel,
      amount: expenseAmount,
      paymentMethod: cashOnly ? 'cash' : expenseMethod,
      expenseDate: date.toISOString(),
      washerId: expenseCategory === 'washer_advance' ? expenseWasher : undefined,
      receiptUrl: expenseReceiptUrl.trim() || undefined,
    });
    if (!validation.success) {
      setError(validation.error.issues[0]?.message ?? 'Dépense invalide.');
      return;
    }
    if (expenseCategory === 'washer_advance' && !expenseWasher) {
      setError('Sélectionnez le laveur concerné par l’avance.');
      return;
    }
    void run('expense', async () => {
      const result = await onAddExpense(station.id, {
        ...validation.data,
        expenseDate: date.toISOString(),
      });
      if (result.ok) {
        setExpenseLabel('');
        setExpenseAmount(1000);
        setExpenseReceiptUrl('');
      }
      return result;
    }, 'Dépense enregistrée.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2"><WalletCards className="h-6 w-6 text-sky-700" /><h1 className="font-display text-2xl font-extrabold text-slate-900">Caisse & dépenses</h1></div>
          <p className="mt-1 text-sm text-slate-600">Ouverture, clôture Z et suivi des dépenses par moyen.</p>
        </div>
        <button type="button" onClick={onBack} className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-600">Retour aux tickets</button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="text-xs font-semibold text-slate-600">Station<select value={station.id} onChange={(event) => onSelectStation(event.target.value)} className="ml-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-normal">{stations.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.city}</option>)}</select></label>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${openSession ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>{openSession ? <><CheckCircle2 className="h-3.5 w-3.5" />Caisse ouverte</> : <><LockKeyhole className="h-3.5 w-3.5" />Aucune caisse ouverte</>}</span>
      </div>

      {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"><AlertCircle className="h-4 w-4" />{error}</div>}
      {message && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"><CheckCircle2 className="h-4 w-4" />{message}</div>}
      {!canViewCash && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">Votre rôle ne permet pas de modifier la caisse ou les dépenses. Les montants sensibles sont masqués.</div>}
      {cashOnly && <p className="rounded-xl bg-sky-50 p-3 text-xs leading-relaxed text-sky-800">Mode espèces actif : les moyens non cash sont uniquement des colonnes de rapprochement. Aucun checkout ou nouveau moyen de paiement n’est activé ici.</p>}

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2"><CircleDollarSign className="h-5 w-5 text-sky-700" /><h2 className="font-display text-lg font-bold">Session de caisse</h2></div>
            {sessions.length > 0 && <select aria-label="Session de caisse" value={selected?.id ?? ''} onChange={(event) => setSelectedId(event.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs">{sessions.map((session) => <option key={session.id} value={session.id}>{new Date(session.openedAt).toLocaleString('fr-FR')} · {session.status === 'open' ? 'Ouverte' : 'Clôturée'}</option>)}</select>}
          </div>

          {!openSession && canOpen && (
            <form onSubmit={open} className="mt-4 space-y-3 rounded-2xl bg-slate-50 p-4">
              <label className="block text-xs font-semibold text-slate-600">Fond de caisse en espèces<input type="number" min="0" step="1" required value={openingFloat} onChange={(event) => setOpeningFloat(Number(event.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal" /></label>
              <label className="block text-xs font-semibold text-slate-600">Note d’ouverture<input value={openingNotes} onChange={(event) => setOpeningNotes(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal" /></label>
              <button type="submit" disabled={submitting === 'open'} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"><LockKeyhole className="h-4 w-4" />{submitting === 'open' ? 'Ouverture…' : 'Ouvrir la caisse'}</button>
            </form>
          )}

          {selected && report ? (
            <div className="mt-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Metric label="Théorique" value={money(report.theoreticalTotal)} />
                <Metric label="Attendu compté" value={money(report.expectedTotal)} />
                <Metric label="Réel saisi" value={money(report.actualTotal)} />
                <Metric label="Écart Z" value={`${report.differenceTotal > 0 ? '+' : ''}${money(report.differenceTotal)}`} tone={report.differenceTotal === 0 ? 'green' : 'amber'} />
              </div>
              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full min-w-[650px] text-left text-xs">
                  <thead className="bg-slate-50 text-[0.625rem] uppercase tracking-wider text-slate-500"><tr><th className="px-3 py-2">Moyen</th><th className="px-3 py-2 text-right">Théorique</th><th className="px-3 py-2 text-right">Attendu</th><th className="px-3 py-2 text-right">Réel compté</th><th className="px-3 py-2 text-right">Écart</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {PAYMENT_METHODS.filter(
                      (method) =>
                        !cashOnly ||
                        method.id === 'cash' ||
                        (report.theoreticalByMethod[method.id] ?? 0) > 0 ||
                        (report.expectedByMethod[method.id] ?? 0) > 0 ||
                        (actual[method.id] ?? 0) > 0
                    ).map((method) => {
                      const difference = (actual[method.id] ?? 0) - report.expectedByMethod[method.id];
                      return <tr key={method.id}>
                        <td className="px-3 py-2 font-semibold text-slate-800">{method.label}</td>
                        <td className="px-3 py-2 text-right font-mono">{money(report.theoreticalByMethod[method.id])}</td>
                        <td className="px-3 py-2 text-right font-mono">{money(report.expectedByMethod[method.id])}</td>
                        <td className="px-3 py-2 text-right">{selected.status === 'open' && canClose ? <input aria-label={`Montant réel ${method.label}`} type="number" min="0" step="1" value={actual[method.id] ?? 0} onChange={(event) => { const parsed = Number(event.target.value); setActual((previous) => ({ ...previous, [method.id]: Number.isFinite(parsed) ? Math.max(0, Math.round(parsed)) : 0 })); }} className="w-28 rounded-lg border border-slate-300 px-2 py-1.5 text-right font-mono" /> : <span className="font-mono">{money(actual[method.id] ?? 0)}</span>}</td>
                        <td className={`px-3 py-2 text-right font-mono ${difference === 0 ? 'text-emerald-700' : 'text-amber-700'}`}>{difference > 0 ? '+' : ''}{money(difference)}</td>
                      </tr>;
                    })}
                  </tbody>
                </table>
              </div>
              <div className="grid gap-3 sm:grid-cols-3"><Metric label="Dépenses opérationnelles" value={permissions.canViewProfit ? formatFCFA(report.operatingExpenses) : '•••'} /><Metric label="Avances laveurs" value={permissions.canViewProfit ? formatFCFA(report.advances) : '•••'} /><Metric label="Bénéfice net réel" value={permissions.canViewProfit ? formatFCFA(report.netReal) : '•••'} /></div>
              {selected.status === 'open' && canClose && <form onSubmit={close} className="space-y-3 rounded-2xl bg-emerald-50 p-4"><label className="block text-xs font-semibold text-emerald-900">Note de clôture Z<textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={2} className="mt-1 w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-sm font-normal" /></label><button type="submit" disabled={submitting === 'close'} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"><Banknote className="h-4 w-4" />{submitting === 'close' ? 'Clôture…' : 'Clôturer avec contrôle Z'}</button></form>}
              {selected.status === 'open' && !canClose && <p className="flex items-center gap-2 text-xs text-amber-700"><LockKeyhole className="h-4 w-4" />Permission de clôture requise pour saisir les montants réels et valider le Z.</p>}
            </div>
          ) : !openSession && <p className="mt-4 rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Ouvrez une session pour commencer la caisse journalière.</p>}
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2"><ReceiptText className="h-5 w-5 text-sky-700" /><h2 className="font-display text-lg font-bold">Nouvelle dépense</h2></div>
          <form onSubmit={addExpense} className="mt-4 space-y-3">
            <label className="block text-xs font-semibold text-slate-600">Libellé<input required value={expenseLabel} onChange={(event) => setExpenseLabel(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-slate-600">Catégorie<select value={expenseCategory} onChange={(event) => setExpenseCategory(event.target.value as ExpenseCategory)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-sm font-normal">{Object.entries(EXPENSE_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
              <label className="text-xs font-semibold text-slate-600">Montant<input type="number" min="1" required value={expenseAmount} onChange={(event) => setExpenseAmount(Number(event.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-2 py-2 text-sm font-normal" /></label>
            </div>
            <label className="block text-xs font-semibold text-slate-600">Date<input type="datetime-local" required value={expenseDate} onChange={(event) => setExpenseDate(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
            <label className="block text-xs font-semibold text-slate-600">Moyen de la dépense<select value={expenseMethod} disabled={cashOnly} onChange={(event) => setExpenseMethod(event.target.value as PaymentMethod)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-normal disabled:bg-slate-100">{PAYMENT_METHODS.filter((method) => !cashOnly || method.id === 'cash').map((method) => <option key={method.id} value={method.id}>{method.label}</option>)}</select></label>
            <label className="block text-xs font-semibold text-slate-600">Justificatif (URL HTTPS, facultatif)<input type="url" value={expenseReceiptUrl} onChange={(event) => setExpenseReceiptUrl(event.target.value)} placeholder="https://…" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
            {expenseCategory === 'washer_advance' && <label className="block text-xs font-semibold text-slate-600">Laveur concerné<select required value={expenseWasher} onChange={(event) => setExpenseWasher(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-normal"><option value="">Choisir un laveur</option>{washers.map((washer) => <option key={washer.id} value={washer.id}>{washer.fullName}</option>)}</select></label>}
            <button type="submit" disabled={!canAddExpense || submitting === 'expense'} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"><Plus className="h-4 w-4" />{submitting === 'expense' ? 'Enregistrement…' : 'Ajouter la dépense'}</button>
          </form>
        </section>
      </div>

      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 p-5"><h2 className="font-display text-lg font-bold">Dépenses de {station.name}</h2><p className="mt-1 text-xs text-slate-500">{stationExpenses.length} dépense(s) · {permissions.canViewProfit ? formatFCFA(stationExpenses.reduce((sum, item) => sum + item.amount, 0)) : '•••'}</p></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-xs"><thead className="bg-slate-50 text-[0.625rem] uppercase tracking-wider text-slate-500"><tr><th className="px-5 py-3">Date</th><th className="px-5 py-3">Libellé</th><th className="px-5 py-3">Catégorie</th><th className="px-5 py-3">Moyen</th><th className="px-5 py-3 text-right">Montant</th>{permissions.canViewProfit && <th className="px-5 py-3 text-right">Action</th>}</tr></thead><tbody className="divide-y divide-slate-100">{stationExpenses.length === 0 ? <tr><td colSpan={permissions.canViewProfit ? 6 : 5} className="px-5 py-8 text-center text-slate-400">Aucune dépense enregistrée.</td></tr> : stationExpenses.map((item) => <tr key={item.id}><td className="px-5 py-3 text-slate-500">{new Date(item.expenseDate).toLocaleString('fr-FR')}</td><td className="px-5 py-3 font-semibold text-slate-800">{item.label}{item.receiptUrl && canViewCash && <a href={item.receiptUrl} target="_blank" rel="noreferrer" className="ml-2 text-xs font-medium text-sky-700 underline">Justificatif</a>}</td><td className="px-5 py-3 text-slate-600">{EXPENSE_LABELS[item.category]}</td><td className="px-5 py-3 text-slate-600">{getPaymentLabel(item.paymentMethod)}</td><td className="px-5 py-3 text-right font-bold text-slate-900">{permissions.canViewProfit ? formatFCFA(item.amount) : '•••'}</td>{permissions.canViewProfit && <td className="px-5 py-3 text-right"><button type="button" onClick={() => void removeExpense(item)} aria-label={`Supprimer la dépense ${item.label}`} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"><Trash2 className="h-4 w-4" /></button></td>}</tr>)}</tbody></table></div>
      </section>
    </div>
  );
}

function Metric({ label, value, tone = 'default' }: { label: string; value: string; tone?: 'default' | 'green' | 'amber' }) {
  const colors = { default: 'text-slate-900', green: 'text-emerald-700', amber: 'text-amber-700' };
  return <div className="rounded-2xl bg-slate-50 p-4"><p className="text-[0.625rem] font-bold uppercase tracking-wider text-slate-500">{label}</p><p className={`mt-2 text-lg font-extrabold ${colors[tone]}`}>{value}</p></div>;
}
