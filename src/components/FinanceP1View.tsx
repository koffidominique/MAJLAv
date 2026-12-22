import { useEffect, useState } from 'react';
import { AlertTriangle, Banknote, Lock, Plus, Save, WalletCards } from 'lucide-react';
import {
  CASH_ONLY_PAYMENTS,
  PAYMENT_METHODS,
  VEHICLE_TYPES,
} from '../constants';
import type {
  CashSession,
  Expense,
  ExpenseCategory,
  ManagerPermissions,
  PaymentMethod,
  PayrollEntry,
  Station,
  StationPricing,
  WashTicket,
} from '../types';
import { formatFCFA, getPaymentLabel } from '../utils/format';
import { calculateCashReport, getStationPricing } from '../utils/p1';

const EXPENSE_LABELS: Record<ExpenseCategory, string> = {
  water: 'Eau',
  electricity_cie: 'Électricité CIE',
  electricity_sodeci: 'Électricité SODECI',
  products: 'Achats produits',
  repairs: 'Réparations',
  washer_advance: 'Avance laveur',
  other: 'Autre dépense',
};

interface ExpenseInput {
  category: ExpenseCategory;
  label: string;
  amount: number;
  paymentMethod: PaymentMethod;
  expenseDate: string;
  washerId?: string;
}

interface Props {
  station: Station;
  tickets: WashTicket[];
  expenses: Expense[];
  cashSessions: CashSession[];
  payrollEntries: PayrollEntry[];
  washers: { id: string; fullName: string }[];
  permissions: ManagerPermissions;
  onOpenCash: (openingFloat: number) => void;
  onCloseCash: (
    sessionId: string,
    actualByMethod: Partial<Record<PaymentMethod, number>>,
    notes?: string
  ) => void;
  onAddExpense: (input: ExpenseInput) => void;
  onDeleteExpense: (expenseId: string) => void;
  onUpdatePricing: (pricing: StationPricing) => void;
}

export function FinanceP1View({
  station,
  tickets,
  expenses,
  cashSessions,
  payrollEntries,
  washers,
  permissions,
  onOpenCash,
  onCloseCash,
  onAddExpense,
  onDeleteExpense,
  onUpdatePricing,
}: Props) {
  const [tab, setTab] = useState<'cash' | 'expenses' | 'pricing'>('cash');
  const sessions = cashSessions
    .filter((session) => session.stationId === station.id)
    .sort((a, b) => b.openedAt.localeCompare(a.openedAt));
  const [selectedId, setSelectedId] = useState(() => sessions.find((s) => s.status === 'open')?.id ?? sessions[0]?.id ?? '');
  const selected = sessions.find((session) => session.id === selectedId) ?? sessions[0];
  const [openingFloat, setOpeningFloat] = useState(5000);
  const [actual, setActual] = useState<Partial<Record<PaymentMethod, number>>>({});
  const [notes, setNotes] = useState('');
  const [expenseCategory, setExpenseCategory] = useState<ExpenseCategory>('water');
  const [expenseLabel, setExpenseLabel] = useState('');
  const [expenseAmount, setExpenseAmount] = useState(1000);
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 16));
  const [expenseWasher, setExpenseWasher] = useState('');
  const [pricing, setPricing] = useState<StationPricing>(() => getStationPricing(station));

  const sessionSignature = sessions.map((session) => `${session.id}:${session.status}`).join('|');
  useEffect(() => {
    setSelectedId(sessions.find((s) => s.status === 'open')?.id ?? sessions[0]?.id ?? '');
  }, [station.id, sessionSignature]);
  const stationPricingSignature = JSON.stringify(station.pricing ?? null);
  useEffect(() => {
    setPricing(getStationPricing(station));
  }, [station.id, stationPricingSignature]);
  useEffect(() => {
    setActual(
      Object.fromEntries(
        PAYMENT_METHODS.map((method) => [method.id, selected?.actualByMethod?.[method.id] ?? 0])
      )
    );
    setNotes(selected?.notes ?? '');
  }, [selected?.id]);

  const stationExpenses = expenses.filter((expense) => expense.stationId === station.id);
  const report = selected ? calculateCashReport(selected, tickets, stationExpenses, payrollEntries) : null;
  const canClose = permissions.canCloseCash && selected?.status === 'open';
  const canViewCash = permissions.canAccessCash || permissions.canViewProfit;
  const cashAmount = (value: number) => canViewCash ? formatFCFA(value) : '•••';

  const addExpense = () => {
    if (!expenseLabel.trim() || expenseAmount <= 0 || !expenseDate || Number.isNaN(new Date(expenseDate).getTime())) return;
    onAddExpense({
      category: expenseCategory,
      label: expenseLabel.trim(),
      amount: Math.round(expenseAmount),
      paymentMethod: 'cash',
      expenseDate: new Date(expenseDate).toISOString(),
      washerId: expenseCategory === 'washer_advance' ? expenseWasher || undefined : undefined,
    });
    setExpenseLabel('');
    setExpenseAmount(1000);
  };

  const updateFormula = (index: number, patch: Record<string, unknown>) => {
    setPricing((previous) => ({
      ...previous,
      formulas: previous.formulas.map((formula, i) => (i === index ? { ...formula, ...patch } : formula)),
      updatedAt: new Date().toISOString(),
    }));
  };

  return (
    <section className="surface-elevated rounded-2xl p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Pilotage P1 · station</h2>
          <p className="text-xs text-slate-500">Caisse journalière, dépenses réelles et tarifs modifiables</p>
        </div>
        <div className="flex rounded-lg bg-slate-100 p-1">
          {([['cash', 'Caisse / Z'], ['expenses', 'Dépenses'], ['pricing', 'Tarifs']] as const).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setTab(id)} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${tab === id ? 'bg-white text-sky-800 shadow-sm' : 'text-slate-600'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'cash' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <label className="text-xs font-semibold text-slate-700">Session
              <select value={selected?.id ?? ''} onChange={(e) => setSelectedId(e.target.value)} className="mt-1 block min-w-52 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-normal">
                {sessions.length === 0 && <option value="">Aucune session</option>}
                {sessions.map((session) => <option key={session.id} value={session.id}>{new Date(session.openedAt).toLocaleDateString('fr-FR')} · {session.status === 'open' ? 'Ouverte' : 'Clôturée'}</option>)}
              </select>
            </label>
            {canViewCash && selected?.status !== 'open' && (
              <label className="text-xs font-semibold text-slate-700">Fond de caisse
                <input type="number" min={0} value={openingFloat} onChange={(e) => setOpeningFloat(Number(e.target.value))} className="mt-1 block w-32 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-normal" />
              </label>
            )}
            {canViewCash && selected?.status !== 'open' && (
              <button type="button" onClick={() => onOpenCash(openingFloat)} className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-2 text-xs font-bold text-white"><Plus className="h-3.5 w-3.5" />Ouvrir une caisse</button>
            )}
            {selected?.status === 'open' && <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700">Session en cours</span>}
          </div>

          {!selected ? (
            <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Ouvrez une session pour commencer la caisse journalière.</p>
          ) : report && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl bg-sky-50 p-4"><p className="text-xs text-sky-700">Encaissements théoriques</p><p className="mt-1 font-mono text-lg font-bold text-slate-900">{cashAmount(report.theoreticalTotal)}</p></div>
                <div className="rounded-xl bg-slate-100 p-4"><p className="text-xs text-slate-600">Montant réel compté</p><p className="mt-1 font-mono text-lg font-bold text-slate-900">{cashAmount(report.actualTotal)}</p></div>
                <div className={`rounded-xl p-4 ${report.differenceTotal === 0 ? 'bg-emerald-50' : 'bg-amber-50'}`}><p className="text-xs text-slate-600">Écart théorique / réel</p><p className={`mt-1 font-mono text-lg font-bold ${report.differenceTotal === 0 ? 'text-emerald-700' : 'text-amber-700'}`}>{canViewCash ? `${report.differenceTotal > 0 ? '+' : ''}${formatFCFA(report.differenceTotal)}` : '•••'}</p></div>
                <div className="rounded-xl bg-slate-900 p-4 text-white"><p className="text-xs text-slate-300">Bénéfice net réel</p><p className="mt-1 font-mono text-lg font-bold">{permissions.canViewProfit ? formatFCFA(report.netReal) : <Lock className="inline h-5 w-5" />}</p>{!permissions.canViewProfit && <p className="mt-1 text-[0.625rem] text-slate-400">Permission propriétaire requise</p>}</div>
              </div>

              {!canViewCash && <p className="flex items-center gap-1 text-xs text-amber-700"><Lock className="h-3.5 w-3.5" />Les montants de caisse sont masqués pour votre rôle.</p>}
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600"><tr><th className="px-3 py-2">Moyen</th><th className="px-3 py-2 text-right">Théorique</th><th className="px-3 py-2 text-right">Réel compté</th><th className="px-3 py-2 text-right">Écart</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {PAYMENT_METHODS.filter(
                      (method) =>
                        !CASH_ONLY_PAYMENTS ||
                        method.id === 'cash' ||
                        (report.expectedByMethod[method.id] ?? 0) > 0 ||
                        (actual[method.id] ?? 0) > 0
                    ).map((method) => (
                      <tr key={method.id}>
                        <td className="px-3 py-2 font-semibold">{method.label}</td>
                        <td className="px-3 py-2 text-right font-mono">{cashAmount(report.expectedByMethod[method.id])}</td>
                        <td className="px-3 py-2 text-right"><input aria-label={`Montant réel ${method.label}`} type="number" min={0} disabled={!canViewCash || selected.status === 'closed'} value={canViewCash ? actual[method.id] ?? 0 : 0} onChange={(e) => setActual((previous) => ({ ...previous, [method.id]: Number(e.target.value) }))} className="w-28 rounded-lg border border-slate-300 px-2 py-1.5 text-right font-mono disabled:bg-slate-100" /></td>
                        <td className={`px-3 py-2 text-right font-mono font-bold ${report.differenceByMethod[method.id] === 0 ? 'text-emerald-700' : 'text-amber-700'}`}>{canViewCash ? `${report.differenceByMethod[method.id] > 0 ? '+' : ''}${formatFCFA(report.differenceByMethod[method.id])}` : '•••'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {selected.status === 'open' ? (
                <div className="flex flex-wrap items-end gap-3">
                  <label className="min-w-52 flex-1 text-xs font-semibold text-slate-700">Note de clôture<input value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-normal" placeholder="Ex. comptage validé avec le gérant" /></label>
                  <button type="button" disabled={!canClose} onClick={() => onCloseCash(selected.id, actual, notes)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"><Banknote className="h-4 w-4" />Valider la clôture Z</button>
                </div>
              ) : <p className="text-xs text-emerald-700">Clôture Z validée le {selected.closedAt ? new Date(selected.closedAt).toLocaleString('fr-FR') : ''}. {selected.closedBy ? `Par ${selected.closedBy}.` : ''}</p>}
              {!permissions.canCloseCash && selected.status === 'open' && <p className="flex items-center gap-1 text-xs text-amber-700"><Lock className="h-3.5 w-3.5" />Votre rôle ne peut pas valider la clôture Z.</p>}
              {permissions.canViewProfit && report && <p className="text-xs text-slate-500">Dépenses hors avances : {formatFCFA(report.operatingExpenses)} · Avances : {formatFCFA(report.advances)} · Paie versée : {formatFCFA(report.paidPayroll)}</p>}
            </>
          )}
        </div>
      )}

      {tab === 'expenses' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <select aria-label="Catégorie de dépense" value={expenseCategory} onChange={(e) => setExpenseCategory(e.target.value as ExpenseCategory)} className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs">{Object.entries(EXPENSE_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
            <input aria-label="Libellé de dépense" value={expenseLabel} onChange={(e) => setExpenseLabel(e.target.value)} placeholder="Libellé" className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs" />
            <input aria-label="Montant de dépense" type="number" min={1} value={expenseAmount} onChange={(e) => setExpenseAmount(Number(e.target.value))} className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs" />
            <div aria-label="Paiement de dépense" className="flex min-h-9 items-center rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-2 text-xs font-semibold text-emerald-800">Espèces</div>
            <input aria-label="Date de dépense" type="datetime-local" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs" />
            {expenseCategory === 'washer_advance' && <select aria-label="Laveur concerné" value={expenseWasher} onChange={(e) => setExpenseWasher(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"><option value="">Choisir un laveur</option>{washers.map((washer) => <option key={washer.id} value={washer.id}>{washer.fullName}</option>)}</select>}
            <button type="button" onClick={addExpense} className="inline-flex items-center justify-center gap-1 rounded-lg bg-sky-700 px-3 py-2 text-xs font-bold text-white"><Plus className="h-3.5 w-3.5" />Ajouter</button>
          </div>
          <div className="flex items-center justify-between"><h3 className="text-sm font-bold text-slate-900">Dépenses opérationnelles</h3>{permissions.canViewProfit && <span className="text-xs font-mono text-slate-600">Total : {formatFCFA(stationExpenses.reduce((sum, expense) => sum + expense.amount, 0))}</span>}</div>
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {stationExpenses.length === 0 && <p className="p-5 text-center text-xs text-slate-500">Aucune dépense enregistrée.</p>}
            {stationExpenses.slice().reverse().map((expense) => <div key={expense.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"><div><p className="font-semibold text-slate-800">{expense.label} <span className="font-normal text-slate-500">· {EXPENSE_LABELS[expense.category]}</span></p><p className="text-slate-500">{new Date(expense.expenseDate).toLocaleString('fr-FR')} · {getPaymentLabel(expense.paymentMethod)}</p></div><div className="flex items-center gap-2"><span className="font-mono font-bold">{permissions.canViewProfit ? formatFCFA(expense.amount) : '•••'}</span>{permissions.canViewProfit && <button type="button" onClick={() => onDeleteExpense(expense.id)} className="rounded-md px-2 py-1 text-rose-600 hover:bg-rose-50" aria-label="Supprimer la dépense">×</button>}</div></div>)}
          </div>
          {!permissions.canViewProfit && <p className="flex items-center gap-1 text-xs text-amber-700"><Lock className="h-3.5 w-3.5" />Le total des dépenses et le bénéfice sont masqués pour ce rôle.</p>}
        </div>
      )}

      {tab === 'pricing' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between"><div><h3 className="text-sm font-bold text-slate-900">Tarifs par formule et véhicule</h3><p className="text-xs text-slate-500">Les modifications s’appliquent aux nouveaux tickets de cette station.</p></div><button type="button" disabled={!permissions.canManagePricing} onClick={() => onUpdatePricing(pricing)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-40"><Save className="h-3.5 w-3.5" />Enregistrer</button></div>
          {!permissions.canManagePricing && <p className="flex items-center gap-1 text-xs text-amber-700"><Lock className="h-3.5 w-3.5" />Lecture seule pour votre rôle.</p>}
          <div className="space-y-3">
            {pricing.formulas.map((formula, index) => (
              <div key={formula.formulaId} className="rounded-xl border border-slate-200 p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" checked={formula.enabled} disabled={!permissions.canManagePricing} onChange={(e) => updateFormula(index, { enabled: e.target.checked })} />{formula.name}</label>
                  <input aria-label={`Nom ${formula.formulaId}`} value={formula.name} disabled={!permissions.canManagePricing} onChange={(e) => updateFormula(index, { name: e.target.value })} className="min-w-40 flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-xs disabled:bg-slate-100" />
                  <label className="text-[0.6875rem] text-slate-600">Base<input aria-label={`Prix base ${formula.formulaId}`} type="number" min={0} value={formula.basePrice} disabled={!permissions.canManagePricing} onChange={(e) => updateFormula(index, { basePrice: Number(e.target.value) })} className="ml-1 w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-xs disabled:bg-slate-100" /></label>
                  <label className="text-[0.6875rem] text-slate-600">Durée<input aria-label={`Durée ${formula.formulaId}`} type="number" min={5} value={formula.estimatedMinutes} disabled={!permissions.canManagePricing} onChange={(e) => updateFormula(index, { estimatedMinutes: Number(e.target.value) })} className="ml-1 w-20 rounded-lg border border-slate-300 px-2 py-1.5 text-xs disabled:bg-slate-100" /></label>
                </div>
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {VEHICLE_TYPES.map((vehicle) => <label key={vehicle.id} className="text-[0.625rem] text-slate-500">{vehicle.label}<input aria-label={`${formula.name} ${vehicle.label}`} type="number" min={0} value={formula.vehiclePrices?.[vehicle.id] ?? formula.basePrice} disabled={!permissions.canManagePricing} onChange={(e) => updateFormula(index, { vehiclePrices: { ...formula.vehiclePrices, [vehicle.id]: Math.max(0, Math.round(Number(e.target.value) || 0)) } })} className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-xs disabled:bg-slate-100" /></label>)}
                </div>
              </div>
            ))}
          </div>
          <p className="flex items-center gap-1 text-[0.6875rem] text-slate-500"><AlertTriangle className="h-3.5 w-3.5" />Un tarif à zéro désactive le calcul du ticket ; vérifiez les prix avant validation.</p>
        </div>
      )}
      <div className="flex items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500"><WalletCards className="h-4 w-4" />{sessions.length} session(s) de caisse · {stationExpenses.length} dépense(s)</div>
    </section>
  );
}
