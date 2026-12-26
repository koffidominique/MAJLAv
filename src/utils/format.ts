import type { PaymentMethod, TicketStatus, VehicleCategoryDefinition, VehicleType } from '../types';
import { PAYMENT_METHODS, VEHICLE_TYPES } from '../constants';

export function formatFCFA(amount: number): string {
  const formatted = new Intl.NumberFormat('fr-FR', {
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
  return `${formatted} FCFA`;
}

export function formatPhoneCI(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  return cleaned;
}

export function formatTimeShort(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export function formatDateShort(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatElapsedMinutes(iso?: string, nowMs = Date.now()): number {
  if (!iso) return 0;
  return Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 60000));
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${String(m).padStart(2, '0')}`;
}

export function formatTrialCountdown(trialEndsAt?: string, nowMs = Date.now()): {
  expired: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  percentRemaining: number;
  label: string;
} {
  if (!trialEndsAt) {
    return {
      expired: true,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      percentRemaining: 0,
      label: 'Expiré',
    };
  }
  const totalMs = 5 * 24 * 60 * 60 * 1000;
  const diff = new Date(trialEndsAt).getTime() - nowMs;
  if (diff <= 0) {
    return {
      expired: true,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      percentRemaining: 0,
      label: 'Essai terminé',
    };
  }
  const days = Math.floor(diff / (24 * 60 * 60 * 1000));
  const hours = Math.floor((diff % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
  const minutes = Math.floor((diff % (60 * 60 * 1000)) / (60 * 1000));
  const seconds = Math.floor((diff % (60 * 1000)) / 1000);
  const percentRemaining = Math.min(100, Math.max(2, (diff / totalMs) * 100));
  const label = `${days}j ${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
  return { expired: false, days, hours, minutes, seconds, percentRemaining, label };
}

export function getPaymentLabel(method: PaymentMethod): string {
  return PAYMENT_METHODS.find((m) => m.id === method)?.label ?? method;
}

export function getVehicleLabel(
  type: VehicleType,
  vehicleCategories?: VehicleCategoryDefinition[]
): string {
  const custom = vehicleCategories?.find((v) => v.id === type)?.label;
  if (custom) return custom;
  const builtIn = VEHICLE_TYPES.find((v) => v.id === type)?.label;
  if (builtIn) return builtIn;
  const pretty = String(type).replace(/[_-]+/g, ' ').trim();
  return pretty ? pretty.charAt(0).toUpperCase() + pretty.slice(1) : String(type);
}

export function getTicketStatusLabel(status: TicketStatus): string {
  const map: Record<TicketStatus, string> = {
    waiting: 'En attente',
    washing: 'En lavage',
    drying: 'Séchage & finition',
    ready: 'Prêt à livrer',
    completed: 'Payé & livré',
    cancelled: 'Annulé',
  };
  return map[status];
}

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function sanitizeText(value: string, maxLen = 160): string {
  return value.trim().slice(0, maxLen);
}

/** Neutralize spreadsheet formula injection on string cells without altering numeric values. */
export function sanitizeSpreadsheetText(value: string | number): string {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  const text = String(value ?? '');
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (cell: string | number) => {
    const s = sanitizeSpreadsheetText(cell);
    if (/[",\r\n;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const csv = [headers.map(escapeCell).join(';'), ...rows.map((r) => r.map(escapeCell).join(';'))].join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
