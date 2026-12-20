import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  ERPDatabase,
  FleetAccount,
  FleetInvoice,
  Station,
  WashTicket,
  Washer,
} from '../types';
import { formatXof, ticketNetAmount } from './p2';
import { getPaymentLabel, sanitizeSpreadsheetText } from '../utils/format';

export { sanitizeSpreadsheetText };

export type ReportRow = Record<string, string | number>;

function safeFilename(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 80);
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function csvCell(value: string | number): string {
  const text = sanitizeSpreadsheetText(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export function downloadCsv(rows: ReportRow[], filename: string): void {
  if (!rows.length) throw new Error('Aucune donnée à exporter.');
  const headers = Object.keys(rows[0]);
  const content = [headers.map(csvCell).join(';'), ...rows.map((row) => headers.map((key) => csvCell(row[key])).join(';'))].join('\r\n');
  downloadBlob(new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8' }), `${safeFilename(filename)}.csv`);
}

export function htmlCell(value: string | number): string {
  return sanitizeSpreadsheetText(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Excel-compatible HTML workbook: opens directly in Excel/LibreOffice without a server. */
export function downloadExcel(rows: ReportRow[], filename: string): void {
  if (!rows.length) throw new Error('Aucune donnée à exporter.');
  const headers = Object.keys(rows[0]);
  const head = headers.map((header) => `<th>${htmlCell(header)}</th>`).join('');
  const body = rows
    .map((row) => `<tr>${headers.map((key) => `<td>${htmlCell(row[key])}</td>`).join('')}</tr>`)
    .join('');
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"><style>table{border-collapse:collapse}th,td{border:1px solid #cbd5e1;padding:6px;font-family:Arial}th{background:#e0f2fe}</style></head><body><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></body></html>`;
  downloadBlob(new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8' }), `${safeFilename(filename)}.xls`);
}

export function downloadPdf(title: string, rows: ReportRow[], filename: string, subtitle?: string): void {
  if (!rows.length) throw new Error('Aucune donnée à exporter.');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const headers = Object.keys(rows[0]);
  doc.setFontSize(17);
  doc.text(title, 14, 16);
  doc.setFontSize(9);
  doc.setTextColor(90);
  doc.text(subtitle || `Généré le ${new Date().toLocaleString('fr-FR')}`, 14, 23);
  autoTable(doc, {
    startY: 29,
    head: [headers],
    body: rows.map((row) => headers.map((key) => String(row[key] ?? ''))),
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [2, 132, 199] },
    alternateRowStyles: { fillColor: [241, 245, 249] },
    margin: { left: 14, right: 14 },
  });
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setFontSize(8);
    doc.setTextColor(100);
    doc.text(`LavePro CI · Page ${page}/${pages}`, 14, doc.internal.pageSize.getHeight() - 7);
  }
  doc.save(`${safeFilename(filename)}.pdf`);
}

function inRange(dateValue: string, from?: string, to?: string): boolean {
  const day = String(dateValue || '').slice(0, 10);
  return (!from || day >= from) && (!to || day <= to);
}

export function buildCashRows(db: ERPDatabase, stationId: string, from?: string, to?: string): ReportRow[] {
  const rows: ReportRow[] = [];
  db.tickets
    .filter((ticket) => ticket.stationId === stationId && ticket.paid && ticket.status !== 'cancelled')
    .filter((ticket) => inRange(ticket.completedAt || ticket.createdAt, from, to))
    .forEach((ticket) => {
      rows.push({
        Date: (ticket.completedAt || ticket.createdAt).slice(0, 10),
        Type: 'Encaissement ticket',
        Référence: ticket.ticketNumber,
        Plaque: ticket.plateNumber,
        Paiement: getPaymentLabel(ticket.paymentMethod),
        Montant: ticketNetAmount(ticket),
      });
    });
  db.expenses
    .filter((expense) => expense.stationId === stationId)
    .filter((expense) => inRange(expense.expenseDate, from, to))
    .forEach((expense) => {
      rows.push({
        Date: expense.expenseDate,
        Type: 'Dépense',
        Référence: expense.label,
        Plaque: '—',
        Paiement: getPaymentLabel(expense.paymentMethod),
        Montant: -Math.abs(expense.amount),
      });
    });
  return rows.sort((a, b) => String(a.Date).localeCompare(String(b.Date)));
}

export function buildWasherRows(db: ERPDatabase, stationId: string, from?: string, to?: string): ReportRow[] {
  const tickets = db.tickets.filter(
    (ticket) =>
      ticket.stationId === stationId &&
      ticket.paid &&
      ticket.status !== 'cancelled' &&
      inRange(ticket.completedAt || ticket.createdAt, from, to)
  );
  return db.washers
    .filter((washer) => washer.stationId === stationId)
    .map((washer) => {
      const assigned = tickets.filter((ticket) => ticket.washerIds.includes(washer.id));
      const attributedRevenue = assigned.reduce((sum, ticket) => {
        const shares = Math.max(1, ticket.washerIds.length);
        return sum + Math.round(ticketNetAmount(ticket) / shares);
      }, 0);
      const commission =
        washer.payrollRule === 'fixed'
          ? 0
          : assigned.reduce((sum, ticket) => {
              const shares = Math.max(1, ticket.washerIds.length);
              return sum + Math.round((ticketNetAmount(ticket) * washer.commissionPercent) / 100 / shares);
            }, 0);
      return {
        Laveur: washer.fullName,
        Lavages: assigned.length,
        'CA attribué': attributedRevenue,
        Commission: commission,
      };
    })
    .sort((a, b) => Number(b.Lavages) - Number(a.Lavages));
}

export function buildStationRevenueRows(
  db: ERPDatabase,
  stations: Station[],
  from?: string,
  to?: string
): ReportRow[] {
  return stations.map((station) => {
    const tickets = db.tickets.filter(
      (ticket) =>
        ticket.stationId === station.id &&
        ticket.paid &&
        ticket.status !== 'cancelled' &&
        inRange(ticket.completedAt || ticket.createdAt, from, to)
    );
    return {
      Station: station.name,
      Commune: station.commune,
      Tickets: tickets.length,
      'CA encaissé': tickets.reduce((sum, ticket) => sum + ticketNetAmount(ticket), 0),
      'Ticket moyen': tickets.length ? Math.round(tickets.reduce((sum, ticket) => sum + ticketNetAmount(ticket), 0) / tickets.length) : 0,
    };
  });
}

export function buildFleetStatementRows(
  account: FleetAccount,
  invoice: FleetInvoice,
  tickets: WashTicket[],
  washers: Washer[]
): ReportRow[] {
  const selected = tickets.filter((ticket) => invoice.ticketIds.includes(ticket.id));
  const rows: ReportRow[] = [
    { Date: invoice.periodStart, Description: 'Abonnement flotte mensuel', Plaque: '—', Montant: account.monthlyAmount },
    ...selected.map((ticket) => ({
      Date: (ticket.completedAt || ticket.createdAt).slice(0, 10),
      Description: `${ticket.ticketNumber} · ${ticket.formulaName}${ticket.washerIds.length ? ` · ${washers.find((washer) => washer.id === ticket.washerIds[0])?.fullName || ''}` : ''}`,
      Plaque: ticket.plateNumber,
      Montant: ticketNetAmount(ticket),
    })),
    { Date: invoice.dueDate, Description: 'TOTAL DE LA FACTURE', Plaque: invoice.invoiceNumber, Montant: invoice.amount },
  ];
  return rows;
}

export function reportTotal(rows: ReportRow[], key = 'Montant'): number {
  return rows.reduce((sum, row) => sum + Number(row[key] || 0), 0);
}

export function money(value: number): string {
  return formatXof(value);
}
