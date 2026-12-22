import type { ReactNode } from 'react';
import type { AccountStatus, PlanId, SupportStatus, UserRole } from '../../types';
import { formatDateShort } from '../../utils/format';

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Webmaster',
  owner: 'Propriétaire',
  manager: 'Gérant',
  cashier: 'Caissier',
};

export const STATUS_LABELS: Record<AccountStatus, string> = {
  active: 'Actif',
  pending_approval: 'En attente',
  suspended: 'Suspendu',
  expired: 'Expiré',
};

export const SUPPORT_STATUS_LABELS: Record<SupportStatus, string> = {
  open: 'Ouvert',
  in_progress: 'En cours',
  resolved: 'Résolu',
};

export const PLAN_LABELS: Record<PlanId, string> = {
  free_trial: 'Essai',
  starter: 'Starter',
  pro: 'Professionnel',
};

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm ${className}`}>
      {children}
    </section>
  );
}

export function PanelHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
      <div>
        <h2 className="font-display text-base font-bold text-slate-900">{title}</h2>
        {description && <p className="mt-1 text-xs text-slate-500">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function Badge({
  children,
  tone = 'slate',
}: {
  children: ReactNode;
  tone?: 'slate' | 'sky' | 'emerald' | 'amber' | 'rose' | 'violet';
}) {
  const tones = {
    slate: 'border-slate-200 bg-slate-100 text-slate-700',
    sky: 'border-sky-200 bg-sky-50 text-sky-700',
    emerald: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    amber: 'border-amber-200 bg-amber-50 text-amber-700',
    rose: 'border-rose-200 bg-rose-50 text-rose-700',
    violet: 'border-violet-200 bg-violet-50 text-violet-700',
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[0.6875rem] font-bold ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: AccountStatus }) {
  const tone = status === 'active'
    ? 'emerald'
    : status === 'pending_approval'
      ? 'amber'
      : status === 'suspended'
        ? 'rose'
        : 'slate';
  return <Badge tone={tone}>{STATUS_LABELS[status]}</Badge>;
}

export function formatDateTime(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return `${formatDateShort(value)} · ${date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
}

export function roleTone(role: UserRole): 'violet' | 'sky' | 'slate' | 'emerald' {
  if (role === 'super_admin') return 'violet';
  if (role === 'owner') return 'sky';
  if (role === 'manager') return 'emerald';
  return 'slate';
}
