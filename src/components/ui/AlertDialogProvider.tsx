import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, Info } from 'lucide-react';

export interface AlertDialogOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'default' | 'destructive';
}

interface AlertDialogContextValue {
  confirm: (options: AlertDialogOptions) => Promise<boolean>;
}

const AlertDialogContext = createContext<AlertDialogContextValue | null>(null);

export function AlertDialogProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<AlertDialogOptions | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const resolveRef = useRef<((confirmed: boolean) => void) | null>(null);

  const confirm = useCallback((options: AlertDialogOptions) => new Promise<boolean>((resolve) => {
    resolveRef.current?.(false);
    resolveRef.current = resolve;
    setRequest(options);
  }), []);

  const finish = useCallback((confirmed: boolean) => {
    const resolve = resolveRef.current;
    resolveRef.current = null;
    setRequest(null);
    if (dialogRef.current?.open) dialogRef.current.close();
    resolve?.(confirmed);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (request && !dialog.open) dialog.showModal();
    else if (!request && dialog.open) dialog.close();
  }, [request]);

  const isDestructive = request?.variant === 'destructive';
  const Icon = isDestructive ? AlertTriangle : Info;
  const headingId = 'shared-alert-dialog-title';
  const descriptionId = 'shared-alert-dialog-description';

  return (
    <AlertDialogContext.Provider value={{ confirm }}>
      {children}
      <dialog
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={headingId}
        aria-describedby={descriptionId}
        onCancel={(event) => {
          event.preventDefault();
          finish(false);
        }}
        onClose={() => {
          if (resolveRef.current) finish(false);
        }}
        className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/55 backdrop:backdrop-blur-sm"
      >
        {request && (
          <div className="p-6 sm:p-7">
            <div className={`mx-auto flex h-12 w-12 items-center justify-center rounded-2xl ${isDestructive ? 'bg-rose-100 text-rose-700' : 'bg-sky-100 text-sky-700'}`} aria-hidden="true">
              <Icon className="h-6 w-6" />
            </div>
            <div className="mt-4 text-center">
              <h2 id={headingId} className="font-display text-lg font-extrabold tracking-tight">{request.title}</h2>
              <p id={descriptionId} className="mt-2 text-sm leading-6 text-slate-600">{request.description}</p>
            </div>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-center">
              <button
                type="button"
                autoFocus
                onClick={() => finish(false)}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2"
              >
                {request.cancelLabel ?? 'Annuler'}
              </button>
              <button
                type="button"
                onClick={() => finish(true)}
                className={`inline-flex min-h-11 items-center justify-center rounded-xl px-4 py-2.5 text-sm font-bold text-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${isDestructive ? 'bg-rose-700 hover:bg-rose-800 focus-visible:ring-rose-600' : 'bg-slate-900 hover:bg-slate-800 focus-visible:ring-slate-700'}`}
              >
                {request.confirmLabel ?? 'Continuer'}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </AlertDialogContext.Provider>
  );
}

export function useAlertDialog(): AlertDialogContextValue {
  const value = useContext(AlertDialogContext);
  if (!value) throw new Error('useAlertDialog must be used inside AlertDialogProvider');
  return value;
}
