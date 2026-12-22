import { useMemo, useState, type FormEvent } from 'react';
import { Building2, Download, FileText, Lock, Plus, Receipt, Wallet } from 'lucide-react';
import type { ERPDatabase, FleetInvoice, PlanDefinition, Station } from '../types';
import { buildFleetStatementRows } from '../lib/reportRows';
import { createFleetInvoice, formatXof, monthBounds } from '../lib/p2';
import { fleetAccountSchema } from '../lib/validation/schemas';
import { EmptyState } from './QueryState';

export interface FleetAccountForm {
  id?: string;
  name: string;
  contactName: string;
  phone: string;
  email?: string;
  plates: string;
  monthlyAmount: number;
  billingDay: number;
}

interface Props {
  db: ERPDatabase;
  station: Station;
  plan: PlanDefinition;
  canViewFinancials: boolean;
  onSaveAccount: (input: FleetAccountForm) => void;
  onIssueInvoice: (accountId: string, period: string) => void;
  onPayInvoice: (invoiceId: string) => void;
  onUpgrade: () => void;
  notify: (message: string) => void;
}

const EMPTY_FORM: FleetAccountForm = {
  name: '', contactName: '', phone: '', email: '', plates: '', monthlyAmount: 25000, billingDay: 1,
};

export function FleetBillingView({ db, station, plan, canViewFinancials, onSaveAccount, onIssueInvoice, onPayInvoice, onUpgrade, notify }: Props) {
  const [form, setForm] = useState<FleetAccountForm>(EMPTY_FORM);
  const [period, setPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [statement, setStatement] = useState<FleetInvoice | null>(null);
  const accounts = db.fleetAccounts.filter((account) => account.stationId === station.id);
  const invoices = db.fleetInvoices.filter((invoice) => invoice.stationId === station.id);
  const unpaid = invoices.filter((invoice) => invoice.status !== 'paid' && invoice.status !== 'draft');
  const statementAccount = statement ? accounts.find((account) => account.id === statement.fleetAccountId) : undefined;
  const statementRows = useMemo(() => {
    if (!statement || !statementAccount) return [];
    return buildFleetStatementRows(statementAccount, statement, db.tickets, db.washers);
  }, [statement, statementAccount, db.tickets, db.washers]);

  if (!canViewFinancials) {
    return (
      <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <Lock className="mx-auto h-8 w-8 text-slate-400" />
        <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-900">Facturation financière masquée</h1>
        <p className="mt-2 text-sm text-slate-600">Votre rôle ne peut pas consulter les comptes, relevés ou impayés flottes.</p>
      </div>
    );
  }

  if (!plan.hasFleetLoyalty) {
    return (
      <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-50 text-sky-700"><Lock className="h-7 w-7" /></span>
        <h1 className="mt-5 font-display text-2xl font-extrabold text-slate-900">Facturation Flottes VTC & Entreprises</h1>
        <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-600">Regroupez plusieurs plaques sous une société, émettez un relevé mensuel PDF et suivez les impayés. Cette fonctionnalité est incluse dans le plan Professionnel.</p>
        <button type="button" onClick={onUpgrade} className="btn-primary-elevated mt-6 rounded-xl px-5 py-3 text-sm font-bold text-white">Découvrir le plan Pro</button>
      </div>
    );
  }

  const save = (event: FormEvent) => {
    event.preventDefault();
    const validation = fleetAccountSchema.safeParse(form);
    if (!validation.success) {
      notify(validation.error.issues[0]?.message ?? 'Informations de la flotte invalides.');
      return;
    }
    onSaveAccount(validation.data);
    setForm(EMPTY_FORM);
    notify('Compte flotte enregistré.');
  };

  const issue = (accountId: string) => {
    const account = accounts.find((item) => item.id === accountId);
    if (!account) return;
    const existing = createFleetInvoice(account, db.tickets, invoices, `${period}-01`);
    if (invoices.some((invoice) => invoice.fleetAccountId === accountId && invoice.periodStart === existing.periodStart && invoice.status !== 'draft')) {
      notify('Un relevé existe déjà pour cette période.');
      return;
    }
    onIssueInvoice(accountId, period);
  };

  const exportStatement = async (format: 'pdf' | 'csv' | 'excel') => {
    if (!statement || !statementRows.length) return;
    const name = `Releve-${statement.invoiceNumber}`;
    try {
      const exporters = await import('../lib/exports');
      if (format === 'pdf') await exporters.downloadPdf(`Relevé ${statementAccount?.name || ''}`, statementRows, name, `${statement.invoiceNumber} · ${monthBounds(statement.periodStart).label} · Échéance ${statement.dueDate}`);
      if (format === 'csv') exporters.downloadCsv(statementRows, name);
      if (format === 'excel') exporters.downloadExcel(statementRows, name);
    } catch {
      notify('Export impossible. Réessayez.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900">Flottes VTC & Entreprises</h1>
          <p className="mt-1 text-sm text-slate-600">Facturation groupée, relevés mensuels et suivi des impayés.</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-right shadow-sm">
          <p className="text-[0.6875rem] font-semibold uppercase tracking-wide text-slate-400">Impayés</p>
          <p className="text-xl font-black text-red-600">{formatXof(unpaid.reduce((sum, invoice) => sum + invoice.amount, 0))}</p>
          <p className="text-[0.6875rem] text-slate-500">{unpaid.length} facture{unpaid.length > 1 ? 's' : ''} ouverte{unpaid.length > 1 ? 's' : ''}</p>
        </div>
      </div>

      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2"><Building2 className="h-5 w-5 text-sky-700" /><h2 className="font-display text-lg font-bold text-slate-900">{form.id ? 'Modifier la société' : 'Nouvelle société flotte'}</h2></div>
        <form onSubmit={save} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-semibold text-slate-600">Société<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal" placeholder="Ex. Trans Abidjan SARL" /></label>
          <label className="text-xs font-semibold text-slate-600">Contact<input required value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal" /></label>
          <label className="text-xs font-semibold text-slate-600">Téléphone<input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal" /></label>
          <label className="text-xs font-semibold text-slate-600">Email<input type="email" value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal" /></label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Plaques (séparées par des virgules)<input required value={form.plates} onChange={(e) => setForm({ ...form, plates: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-sm font-normal uppercase" placeholder="4821 KY 01, 1234 AB 09" /></label>
          <label className="text-xs font-semibold text-slate-600">Abonnement mensuel (FCFA)<input required min="0" type="number" value={form.monthlyAmount} onChange={(e) => setForm({ ...form, monthlyAmount: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal" /></label>
          <label className="text-xs font-semibold text-slate-600">Jour de facturation<input required min="1" max="28" type="number" value={form.billingDay} onChange={(e) => setForm({ ...form, billingDay: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal" /></label>
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
            <button type="submit" className="btn-primary-elevated inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white"><Plus className="h-4 w-4" />{form.id ? 'Enregistrer les modifications' : 'Ajouter la société'}</button>
            {form.id && <button type="button" onClick={() => setForm(EMPTY_FORM)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600">Annuler</button>}
          </div>
        </form>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        {accounts.map((account) => (
          <article key={account.id} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div><h3 className="font-display text-lg font-extrabold text-slate-900">{account.name}</h3><p className="text-xs text-slate-500">{account.contactName} · {account.phone}</p></div>
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[0.625rem] font-bold text-emerald-700">{account.status === 'active' ? 'Active' : 'Suspendue'}</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">{account.plateNumbers.map((plate) => <span key={plate} className="rounded-lg bg-slate-100 px-2 py-1 font-mono text-[0.6875rem] font-bold text-slate-700">{plate}</span>)}</div>
            <div className="mt-4 flex items-end justify-between gap-3 border-t border-slate-100 pt-3">
              <div><p className="text-[0.6875rem] text-slate-400">Abonnement</p><p className="font-extrabold text-slate-900">{formatXof(account.monthlyAmount)} / mois</p></div>
              <div className="flex gap-2">
                <button type="button" onClick={() => { setForm({ id: account.id, name: account.name, contactName: account.contactName, phone: account.phone, email: account.email || '', plates: account.plateNumbers.join(', '), monthlyAmount: account.monthlyAmount, billingDay: account.billingDay }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600">Modifier</button>
                <button type="button" onClick={() => issue(account.id)} className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-2 text-xs font-bold text-white"><Receipt className="h-3.5 w-3.5" />Relevé {period}</button>
              </div>
            </div>
          </article>
        ))}
        {accounts.length === 0 && <div className="lg:col-span-2"><EmptyState title="Aucune société flotte" message="Ajoutez une société pour regrouper ses plaques et émettre des relevés." /></div>}
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-display text-lg font-bold text-slate-900">Relevés & impayés</h2><p className="text-xs text-slate-500">Les encaissements manuels sont enregistrés en espèces.</p></div>
          <label className="text-xs font-semibold text-slate-500">Période<input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="ml-2 rounded-lg border border-slate-300 px-2 py-2 text-sm" /></label>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead><tr className="border-b border-slate-100 text-[0.6875rem] uppercase tracking-wide text-slate-400"><th className="py-3">Facture</th><th>Société</th><th>Période</th><th>Échéance</th><th>Montant</th><th>Statut</th><th className="text-right">Actions</th></tr></thead>
            <tbody>{invoices.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((invoice) => {
              const account = accounts.find((item) => item.id === invoice.fleetAccountId);
              const late = invoice.status !== 'paid' && invoice.status !== 'draft' && new Date(`${invoice.dueDate}T23:59:59`).getTime() < Date.now();
              return <tr key={invoice.id} className="border-b border-slate-50 last:border-0"><td className="py-3 font-mono text-xs font-bold">{invoice.invoiceNumber}</td><td>{account?.name || 'Société'}</td><td className="text-xs">{invoice.periodStart} → {invoice.periodEnd}</td><td className="text-xs">{invoice.dueDate}</td><td className="font-bold">{formatXof(invoice.amount)}</td><td><span className={`rounded-full px-2 py-1 text-[0.625rem] font-bold ${invoice.status === 'paid' ? 'bg-emerald-50 text-emerald-700' : late ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'}`}>{invoice.status === 'paid' ? 'Payée' : late ? 'En retard' : invoice.status === 'draft' ? 'Brouillon' : 'À payer'}</span></td><td><div className="flex justify-end gap-1.5"><button type="button" onClick={() => setStatement(invoice)} className="rounded-lg border border-slate-200 p-2 text-slate-600" title="Voir le relevé"><FileText className="h-4 w-4" /></button>{invoice.status !== 'paid' && invoice.status !== 'draft' && <button type="button" onClick={() => onPayInvoice(invoice.id)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-2 text-[0.6875rem] font-bold text-emerald-700"><Wallet className="h-3.5 w-3.5" />Espèces</button>}</div></td></tr>;
            })}</tbody>
          </table>
          {invoices.length === 0 && <EmptyState title="Aucun relevé émis" message="Choisissez une société et une période pour créer un relevé." />}
        </div>
      </section>

      {statement && statementAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm" onClick={() => setStatement(null)}>
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-3"><div><h2 className="font-display text-xl font-extrabold text-slate-900">Relevé {statement.invoiceNumber}</h2><p className="mt-1 text-sm text-slate-500">{statementAccount.name} · {monthBounds(statement.periodStart).label}</p></div><button type="button" onClick={() => setStatement(null)} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600">Fermer</button></div>
            <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[500px] text-left text-sm"><thead><tr className="border-b border-slate-100 text-xs text-slate-400"><th className="py-2">Date</th><th>Description</th><th>Plaque</th><th className="text-right">Montant</th></tr></thead><tbody>{statementRows.map((row, index) => <tr key={index} className="border-b border-slate-50"><td className="py-2 text-xs">{row.Date}</td><td>{row.Description}</td><td className="font-mono text-xs">{row.Plaque}</td><td className="text-right font-bold">{formatXof(Number(row.Montant))}</td></tr>)}</tbody></table></div>
            <div className="mt-5 flex flex-wrap gap-2"><button type="button" onClick={() => void exportStatement('pdf')} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white"><Download className="h-4 w-4" />PDF</button><button type="button" onClick={() => void exportStatement('csv')} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600">CSV</button><button type="button" onClick={() => void exportStatement('excel')} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600">Excel</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
