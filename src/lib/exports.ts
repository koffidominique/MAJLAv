import { sanitizeSpreadsheetText } from '../utils/format';
import type { ReportRow } from './reportRows';

export { sanitizeSpreadsheetText };
export {
  buildCashRows,
  buildFleetStatementRows,
  buildStationRevenueRows,
  buildWasherRows,
  money,
  reportTotal,
} from './reportRows';
export type { ReportRow } from './reportRows';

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
  const headers = Object.keys(rows[0]!);
  const content = [headers.map(csvCell).join(';'), ...rows.map((row) => headers.map((key) => csvCell(row[key]!)).join(';'))].join('\r\n');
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
  const headers = Object.keys(rows[0]!);
  const head = headers.map((header) => `<th>${htmlCell(header)}</th>`).join('');
  const body = rows
    .map((row) => `<tr>${headers.map((key) => `<td>${htmlCell(row[key]!)}</td>`).join('')}</tr>`)
    .join('');
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"><style>table{border-collapse:collapse}th,td{border:1px solid #cbd5e1;padding:6px;font-family:Arial}th{background:#e0f2fe}</style></head><body><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></body></html>`;
  downloadBlob(new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8' }), `${safeFilename(filename)}.xls`);
}

export async function downloadPdf(title: string, rows: ReportRow[], filename: string, subtitle?: string): Promise<void> {
  if (!rows.length) throw new Error('Aucune donnée à exporter.');
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const headers = Object.keys(rows[0]!);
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

