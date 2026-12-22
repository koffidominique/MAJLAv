import { useEffect, useState } from 'react';
import { Check, Copy, Mail, ReceiptText, Send, UserPlus, Wallet } from 'lucide-react';
import type {
  Expense,
  ManagerInvite,
  ManagerPermissions,
  PayrollEntry,
  PlanDefinition,
  Station,
  WashTicket,
  Washer,
} from '../types';
import { formatFCFA } from '../utils/format';
import {
  NO_PERMISSIONS,
  calculatePayroll,
  managerInviteEmailLink,
  managerInviteLink,
  payrollReceiptNumber,
  whatsappLink,
} from '../utils/p1';
import { managerInviteSchema } from '../lib/validation/schemas';
import { GRANULAR_PERMISSION_DESCRIPTORS } from '../lib/permissions';
import { EmptyState } from './QueryState';

interface InviteInput {
  email: string;
  role: 'manager' | 'cashier';
  permissions: ManagerPermissions;
}

interface Props {
  station: Station;
  washers: Washer[];
  tickets: WashTicket[];
  expenses: Expense[];
  payrollEntries: PayrollEntry[];
  invites: ManagerInvite[];
  permissions: ManagerPermissions;
  plan: PlanDefinition;
  onUpgrade: () => void;
  onCreatePayroll: (
    washer: Washer,
    calculation: { grossCommission: number; advanceAmount: number; netPay: number },
    periodStart: string,
    periodEnd: string
  ) => void;
  onMarkPayrollPaid: (
    entry: PayrollEntry,
    paymentMethod: PayrollEntry['paymentMethod']
  ) => void;
  onInvite: (input: InviteInput) => Promise<string> | string;
  onRevokeInvite: (inviteId: string) => void;
}

function monthBounds(reference = new Date()) {
  const now = reference;
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  return { start: start.toISOString(), end: end.toISOString() };
}

export function PayrollView({
  station,
  washers,
  tickets,
  expenses,
  payrollEntries,
  invites,
  permissions,
  plan,
  onUpgrade,
  onCreatePayroll,
  onMarkPayrollPaid,
  onInvite,
  onRevokeInvite,
}: Props) {
  const [cursor, setCursor] = useState(() => new Date());
  const initial = monthBounds(cursor);
  const [periodStart, setPeriodStart] = useState(initial.start.slice(0, 10));
  const [periodEnd, setPeriodEnd] = useState(initial.end.slice(0, 10));
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'manager' | 'cashier'>('manager');
  const [invitePermissions, setInvitePermissions] = useState<ManagerPermissions>({ ...NO_PERMISSIONS, canManageTeam: true });
  const [inviteLink, setInviteLink] = useState('');
  const [lastInviteEmail, setLastInviteEmail] = useState('');
  const [inviteError, setInviteError] = useState('');
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState<'payroll' | 'invites'>('payroll');

  useEffect(() => {
    const bounds = monthBounds(cursor);
    setPeriodStart(bounds.start.slice(0, 10));
    setPeriodEnd(bounds.end.slice(0, 10));
  }, [cursor]);

  const changeMonth = (delta: number) => {
    setCursor((previous) => new Date(previous.getFullYear(), previous.getMonth() + delta, 1));
  };

  const start = periodStart
    ? new Date(`${periodStart}T00:00:00`).toISOString()
    : initial.start;
  const end = periodEnd
    ? new Date(`${periodEnd}T23:59:59.999`).toISOString()
    : initial.end;
  const stationPayroll = payrollEntries
    .filter((entry) => entry.stationId === station.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const stationInvites = invites
    .filter((invite) => invite.stationId === station.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const invalidPeriod = !periodStart || !periodEnd || periodStart > periodEnd;
  const monthlyCalculations = washers.map((washer) => ({
    washer,
    calculation: calculatePayroll(washer, tickets, expenses, start, end),
  }));
  const monthEntries = invalidPeriod ? [] : stationPayroll.filter((entry) =>
    entry.periodStart.slice(0, 10) >= periodStart && entry.periodEnd.slice(0, 10) <= periodEnd
  );
  const totalNet = monthlyCalculations.reduce((sum, item) => sum + item.calculation.netPay, 0);
  const pendingNet = monthEntries.filter((entry) => entry.status === 'pending').reduce((sum, entry) => sum + entry.netPay, 0);
  const paidNet = monthEntries.filter((entry) => entry.status === 'paid').reduce((sum, entry) => sum + entry.netPay, 0);

  const submitInvite = async () => {
    if (!permissions.canManageTeam) return;
    setInviteError('');
    const validation = managerInviteSchema.safeParse({
      email,
      role,
      permissions: invitePermissions,
    });
    if (!validation.success) {
      setInviteError(validation.error.issues[0]?.message ?? 'Invitation invalide.');
      return;
    }
    try {
      const link = await onInvite(validation.data);
      setInviteLink(link);
      setLastInviteEmail(validation.data.email);
      setEmail('');
    } catch (error) {
      setInviteError(error instanceof Error ? error.message : 'Invitation impossible à créer.');
    }
  };

  const copyLink = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setInviteError('Copie impossible : sélectionnez le lien manuellement.');
    }
  };

  return (
    <section className="surface-elevated rounded-2xl p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-display text-lg font-bold text-slate-900">{plan.hasCommissions ? 'Commissions & Paie' : 'Paie & Invitations'}</h2><p className="text-xs text-slate-500">{plan.hasCommissions ? 'Relevé mensuel par laveur, avances, validation des paiements et invitations' : 'Gestion des invitations d’équipe et de la paie'}</p></div>
        <div className="flex rounded-lg bg-slate-100 p-1">
          {([['payroll', 'Paie'], ['invites', 'Invitations']] as const).map(([id, label]) => <button key={id} type="button" onClick={() => setTab(id)} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${tab === id ? 'bg-white text-sky-800 shadow-sm' : 'text-slate-600'}`}>{label}</button>)}
        </div>
      </div>

      {tab === 'payroll' && (
        !plan.hasCommissions ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
            <p className="text-sm font-bold text-slate-900">Le calcul automatique des commissions est inclus dans Professionnel.</p>
            <p className="mx-auto mt-2 max-w-lg text-xs text-slate-500">La paie et les invitations restent disponibles; passez au plan Professionnel pour les relevés et calculs mensuels automatiques.</p>
            <button type="button" onClick={onUpgrade} className="mt-4 inline-flex items-center rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-bold text-white">Découvrir Professionnel</button>
          </div>
        ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 p-3 text-white">
            <div><p className="text-[0.6875rem] text-slate-300">Relevé mensuel</p><p className="mt-1 text-sm font-bold capitalize">{initial.start ? new Date(`${periodStart}T12:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : ''}</p></div>
            <div className="flex gap-2"><button type="button" onClick={() => changeMonth(-1)} className="rounded-lg bg-white/10 px-3 py-2 text-xs font-bold">← Mois précédent</button><button type="button" onClick={() => changeMonth(1)} className="rounded-lg bg-white/10 px-3 py-2 text-xs font-bold">Mois suivant →</button></div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-sky-50 p-3"><p className="text-[0.625rem] font-bold uppercase text-sky-700">Net calculé</p><p className="mt-1 font-mono text-sm font-bold text-slate-900">{formatFCFA(totalNet)}</p></div>
            <div className="rounded-xl bg-amber-50 p-3"><p className="text-[0.625rem] font-bold uppercase text-amber-700">En attente</p><p className="mt-1 font-mono text-sm font-bold text-slate-900">{formatFCFA(pendingNet)}</p></div>
            <div className="rounded-xl bg-emerald-50 p-3"><p className="text-[0.625rem] font-bold uppercase text-emerald-700">Versé</p><p className="mt-1 font-mono text-sm font-bold text-slate-900">{formatFCFA(paidNet)}</p></div>
          </div>
          {invalidPeriod && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">La date de fin doit être postérieure ou égale à la date de début.</p>}
          <div className="flex flex-wrap items-end gap-3 rounded-xl bg-slate-50 p-3">
            <label className="text-xs font-semibold text-slate-700">Début<input type="date" required value={periodStart} onChange={(e) => { if (e.target.value) setPeriodStart(e.target.value); }} className="mt-1 block rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs font-normal" /></label>
            <label className="text-xs font-semibold text-slate-700">Fin<input type="date" required value={periodEnd} onChange={(e) => { if (e.target.value) setPeriodEnd(e.target.value); }} className="mt-1 block rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs font-normal" /></label>
            <p className="pb-2 text-[0.6875rem] text-slate-500">Commission partagée entre laveurs · avances déduites du net</p>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600"><tr><th className="px-3 py-2">Laveur</th><th className="px-3 py-2 text-right">Base / commission</th><th className="px-3 py-2 text-right">Avances</th><th className="px-3 py-2 text-right">Net</th><th className="px-3 py-2 text-right">Action</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {monthlyCalculations.map(({ washer, calculation }) => {
                  const existingEntry = monthEntries.find((entry) => entry.washerId === washer.id);
                  return <tr key={washer.id}><td className="px-3 py-3"><p className="font-semibold text-slate-900">{washer.fullName}</p><p className="text-slate-500">{washer.payrollRule === 'fixed' ? `Salaire fixe · ${formatFCFA(washer.fixedMonthlySalary ?? 0)}` : `${washer.commissionPercent}% de commission`}</p></td><td className="px-3 py-3 text-right font-mono">{formatFCFA(calculation.grossCommission)}</td><td className="px-3 py-3 text-right font-mono text-amber-700">−{formatFCFA(calculation.advanceAmount)}</td><td className="px-3 py-3 text-right font-mono font-bold text-emerald-700">{formatFCFA(calculation.netPay)}</td><td className="px-3 py-3 text-right">{existingEntry ? <span className={`rounded-lg px-2 py-1.5 text-[0.6875rem] font-bold ${existingEntry.status === 'paid' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{existingEntry.status === 'paid' ? 'Versement validé' : 'Versement en attente'}</span> : <button type="button" disabled={!permissions.canManageTeam || invalidPeriod || calculation.netPay <= 0} onClick={() => onCreatePayroll(washer, calculation, start, end)} className="inline-flex items-center gap-1 rounded-lg bg-sky-700 px-3 py-2 text-[0.6875rem] font-bold text-white disabled:opacity-40"><Wallet className="h-3.5 w-3.5" />Préparer le versement</button>}</td></tr>;
                })}
                {washers.length === 0 && <tr><td colSpan={5} className="p-3"><EmptyState title="Aucun laveur" message="Ajoutez d’abord un laveur à l’équipe." /></td></tr>}
              </tbody>
            </table>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-bold text-slate-900">Historique des versements</h3>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {monthEntries.length === 0 && <EmptyState title="Aucun versement" message="Aucun versement pour cette période." />}
              {monthEntries.map((entry) => {
                const washer = washers.find((item) => item.id === entry.washerId);
                const message = `Reçu de paie ${payrollReceiptNumber(entry)} · ${station.name}\nPériode : ${entry.periodStart.slice(0, 10)} au ${entry.periodEnd.slice(0, 10)}\nNet versé : ${formatFCFA(entry.netPay)}\nStatut : ${entry.status === 'paid' ? 'payé' : 'à verser'}`;
                return <div key={entry.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-3"><div><p className="text-xs font-semibold text-slate-900">{washer?.fullName ?? 'Laveur'} · {formatFCFA(entry.netPay)}</p><p className="text-[0.6875rem] text-slate-500">Reçu {payrollReceiptNumber(entry)} · {entry.periodStart.slice(0, 10)} → {entry.periodEnd.slice(0, 10)} · {entry.status === 'paid' ? 'Versé' : 'En attente'}</p></div><div className="flex flex-wrap gap-2">{entry.status === 'pending' && permissions.canManageTeam && <button type="button" onClick={() => onMarkPayrollPaid(entry, 'cash')} className="rounded-lg bg-emerald-700 px-3 py-2 text-[0.6875rem] font-bold text-white">Marquer versé en espèces</button>}<a href={whatsappLink(washer?.phone ?? '', message)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-[0.6875rem] font-bold text-slate-700"><Send className="h-3.5 w-3.5" />Reçu WhatsApp</a></div></div>;
              })}
            </div>
          </div>
          {!permissions.canManageTeam && <p className="text-xs text-amber-700">Votre rôle ne permet pas de créer ou valider un versement.</p>}
        </div>
        )
      )}

      {tab === 'invites' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-sky-200 bg-sky-50 p-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-sky-950"><UserPlus className="h-4 w-4" />Inviter un gérant ou caissier</h3>
            <p className="mt-1 text-xs text-sky-800">Lien unique + email. En mode Supabase, un magic link sans mot de passe est envoyé ; le rôle est appliqué après acceptation.</p>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="gerant@station.ci" className="rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs" />
              <select value={role} onChange={(e) => setRole(e.target.value as 'manager' | 'cashier')} className="rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs"><option value="manager">Gérant</option><option value="cashier">Caissier</option></select>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {GRANULAR_PERMISSION_DESCRIPTORS.map((permission) => <label key={permission.key} title={permission.description} className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={Boolean(invitePermissions[permission.key])} onChange={(event) => setInvitePermissions((previous) => {
                const next = { ...previous, [permission.key]: event.target.checked };
                if (permission.key === 'canAccessCash' && !event.target.checked) next.canCloseCash = false;
                if (permission.key === 'canCloseCash' && event.target.checked) next.canAccessCash = true;
                return next;
              })} />{permission.label}</label>)}
            </div>
            <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={!permissions.canManageTeam || !email.trim()} onClick={() => void submitInvite()} className="inline-flex items-center gap-1 rounded-lg bg-sky-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-40"><Mail className="h-3.5 w-3.5" />Créer l’invitation</button>{inviteLink && <a href={managerInviteEmailLink(lastInviteEmail, inviteLink.split('/').pop()?.split('?')[0] ?? '', station.name)} className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-white px-3 py-2 text-xs font-bold text-sky-800"><Send className="h-3.5 w-3.5" />Ouvrir le mailto</a>}</div>
            {inviteError && <p className="mt-2 text-xs text-rose-700">{inviteError}</p>}
            {inviteLink && <div className="mt-3 flex items-center gap-2 rounded-lg bg-white p-2"><input readOnly value={inviteLink} className="min-w-0 flex-1 bg-transparent font-mono text-[0.6875rem] text-slate-600" /><button type="button" onClick={() => void copyLink(inviteLink)} className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-1.5 text-[0.6875rem] font-bold text-white">{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? 'Copié' : 'Copier'}</button></div>}
          </div>
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {stationInvites.length === 0 && <EmptyState title="Aucune invitation" message="Créez une invitation pour ajouter un membre à la station." />}
            {stationInvites.map((invite) => {
              const link = managerInviteLink(invite.inviteToken);
              return <div key={invite.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-3"><div><p className="text-xs font-semibold text-slate-900">{invite.email} · {invite.role === 'manager' ? 'Gérant' : 'Caissier'}</p><p className="text-[0.6875rem] text-slate-500">{invite.status === 'accepted' ? 'Acceptée' : invite.status === 'revoked' ? 'Révoquée' : 'En attente'} · {invite.permissions.canViewProfit ? 'bénéfices visibles' : 'bénéfices masqués'} · suppression tickets : {invite.permissions.canDeleteTickets ? 'oui' : 'non'}</p></div><div className="flex gap-2"><button type="button" onClick={() => void copyLink(link)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-[0.6875rem] font-bold">Copier le lien</button>{invite.status === 'pending' && permissions.canManageTeam && <button type="button" onClick={() => onRevokeInvite(invite.id)} className="rounded-lg border border-rose-200 px-2 py-1.5 text-[0.6875rem] font-bold text-rose-700">Révoquer</button>}</div></div>;
            })}
          </div>
          {!permissions.canManageTeam && <p className="text-xs text-amber-700">Seul un propriétaire ou un gérant autorisé peut inviter des membres.</p>}
          <p className="flex items-center gap-1 text-[0.6875rem] text-slate-500"><ReceiptText className="h-3.5 w-3.5" />Les permissions sont aussi appliquées dans les policies Supabase après migration.</p>
        </div>
      )}
    </section>
  );
}
