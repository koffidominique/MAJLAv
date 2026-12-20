import { useMemo, useState } from 'react';
import { Download, FileText, Lock, ShieldCheck } from 'lucide-react';
import type { AuditEntry, ERPDatabase, Station } from '../types';
import { downloadCsv, downloadPdf, type ReportRow } from '../lib/exports';
import { formatXof } from '../lib/p2';
import { EmptyState } from './QueryState';

const ACTION_LABELS: Record<AuditEntry['action'], string> = {
  ticket_created: 'Création de ticket',
  ticket_cancelled: 'Annulation de ticket',
  ticket_status_changed: 'Changement de statut',
  ticket_paid: 'Encaissement',
  ticket_price_changed: 'Modification de prix',
  ticket_discount: 'Remise',
  pricing_changed: 'Modification des tarifs',
  fleet_invoice_issued: 'Relevé flotte émis',
  fleet_invoice_paid: 'Facture flotte payée',
  cash_request_pending: 'Demande d’abonnement en attente',
  cash_webmaster_notified: 'Notification Webmaster créée',
  cash_payment_confirmed: 'Espèces confirmées',
  cash_request_rejected: 'Demande d’abonnement refusée',
  cash_reference_issued: 'Code cash protégé émis',
  cash_reference_revealed: 'Consultation historique (désactivée)',
  cash_reference_transmitted: 'Transmission de référence confirmée',
  cash_reference_revoked: 'Référence révoquée',
  cash_reference_attempt: 'Tentative de validation cash',
  cash_reference_failed: 'Tentative cash infructueuse',
  cash_reference_expired: 'Référence cash expirée',
  cash_subscription_activated: 'Abonnement cash activé',
};

interface Props {
  db: ERPDatabase;
  station: Station;
  canViewAudit: boolean;
  canViewFinancials: boolean;
}

export function AuditView({ db, station, canViewAudit, canViewFinancials }: Props) {
  const [query, setQuery] = useState('');
  const entries = useMemo(() => db.auditEntries
    .filter((entry) => entry.stationId === station.id)
    .filter((entry) => !query.trim() || `${entry.label} ${entry.actorName} ${entry.reason || ''} ${entry.ticketId || ''}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [db.auditEntries, station.id, query]);
  const rows: ReportRow[] = entries.map((entry) => ({
    Date: entry.createdAt,
    Action: ACTION_LABELS[entry.action],
    Auteur: entry.actorName,
    Ticket: entry.ticketId || '—',
    Ancien: canViewFinancials ? entry.oldValue ?? '—' : '•••',
    Nouveau: canViewFinancials ? entry.newValue ?? '—' : '•••',
    Montant: canViewFinancials ? entry.amount ?? 0 : '•••',
    Motif: entry.reason || '—',
  }));
  const exportRows = (format: 'csv' | 'pdf') => {
    if (!rows.length || !canViewFinancials) return;
    const name = `Audit-${station.name}-${new Date().toISOString().slice(0, 10)}`;
    if (format === 'csv') downloadCsv(rows, name);
    else downloadPdf(`Journal d’audit · ${station.name}`, rows, name);
  };

  if (!canViewAudit) {
    return <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center"><Lock className="mx-auto h-8 w-8 text-slate-400" /><h1 className="mt-4 font-display text-2xl font-extrabold text-slate-900">Audit réservé aux permissions opérationnelles</h1></div>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="font-display text-2xl font-extrabold text-slate-900">Journal d’audit</h1><p className="mt-1 text-sm text-slate-600">Annulations, remises et modifications de prix · {station.name}</p></div><div className="flex gap-2"><button type="button" disabled={!canViewFinancials} onClick={() => exportRows('csv')} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600"><Download className="h-4 w-4" />CSV</button><button type="button" disabled={!canViewFinancials} onClick={() => exportRows('pdf')} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white"><FileText className="h-4 w-4" />PDF</button></div></div>
      <div className="rounded-2xl border border-sky-100 bg-sky-50 p-4 text-xs leading-relaxed text-sky-800"><ShieldCheck className="mr-2 inline h-4 w-4" />Les entrées sont conservées avec la date, l’auteur et le motif. Elles ne sont pas effacées lors d’une suppression de ticket.</div>
      <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un ticket, un auteur ou un motif…" className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-sky-600" />
      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead><tr className="border-b border-slate-100 text-[11px] uppercase tracking-wide text-slate-400"><th className="px-4 py-3">Date</th><th>Action</th><th>Auteur</th><th>Ticket</th><th>Ancien → nouveau</th><th>Montant</th><th>Motif</th></tr></thead><tbody>{entries.map((entry) => <tr key={entry.id} className="border-b border-slate-50 last:border-0"><td className="px-4 py-3 text-xs text-slate-500">{new Date(entry.createdAt).toLocaleString('fr-FR')}</td><td className="py-3 font-semibold text-slate-800">{ACTION_LABELS[entry.action]}</td><td className="py-3 text-xs">{entry.actorName}</td><td className="py-3 font-mono text-xs">{entry.ticketId || '—'}</td><td className="py-3 text-xs">{canViewFinancials ? `${entry.oldValue ?? '—'} → ${entry.newValue ?? '—'}` : '•••'}</td><td className="py-3 text-xs font-bold">{canViewFinancials ? entry.amount !== undefined ? formatXof(entry.amount) : '—' : '•••'}</td><td className="max-w-[220px] py-3 text-xs text-slate-500">{entry.reason || '—'}</td></tr>)}</tbody></table>{entries.length === 0 && <EmptyState title="Aucune entrée d’audit" message="Les actions de cette station apparaîtront ici." />}</div>
      </section>
    </div>
  );
}
