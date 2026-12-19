import type { ReactNode } from 'react';
import { AlertCircle, Inbox, Loader2, RefreshCw } from 'lucide-react';

export function LoadingState({ label = 'Chargement des données…' }: { label?: string }) {
  return (
    <div role="status" className="flex min-h-40 items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
      <Loader2 className="h-5 w-5 animate-spin text-sky-600" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : 'Impossible de charger les données.';
  return (
    <div role="alert" className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center">
      <AlertCircle className="h-6 w-6 text-rose-600" />
      <p className="max-w-md text-sm text-rose-800">{message}</p>
      {onRetry && <button type="button" onClick={onRetry} className="inline-flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-xs font-bold text-rose-700 shadow-sm"><RefreshCw className="h-4 w-4" />Réessayer</button>}
    </div>
  );
}

export function EmptyState({ title = 'Aucune donnée', message = 'Les résultats apparaîtront ici.' }: { title?: string; message?: string }) {
  return (
    <div className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
      <Inbox className="h-6 w-6 text-slate-400" />
      <p className="text-sm font-bold text-slate-700">{title}</p>
      <p className="text-xs text-slate-500">{message}</p>
    </div>
  );
}

interface QueryBoundaryProps<T> {
  data: T | null | undefined;
  isLoading: boolean;
  error?: unknown;
  isEmpty?: boolean;
  onRetry?: () => void;
  loadingLabel?: string;
  emptyTitle?: string;
  emptyMessage?: string;
  children: (data: T) => ReactNode;
}

/** One consistent loading/error/empty/success contract for server-backed views. */
export function QueryBoundary<T>({
  data,
  isLoading,
  error,
  isEmpty = false,
  onRetry,
  loadingLabel,
  emptyTitle,
  emptyMessage,
  children,
}: QueryBoundaryProps<T>) {
  if (isLoading) return <LoadingState label={loadingLabel} />;
  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  if (isEmpty || data === null || data === undefined || (Array.isArray(data) && data.length === 0)) {
    return <EmptyState title={emptyTitle} message={emptyMessage} />;
  }
  return <>{children(data as T)}</>;
}
