import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, BellRing, CheckCheck, CarFront, ChevronDown, CreditCard, LifeBuoy, PackageOpen, Settings2, Wallet, X, XCircle } from 'lucide-react';
import type { AppNotification } from '../lib/p2';
import { useNotifications, type PushCategory } from '../hooks/useNotifications';

interface Props {
  notifications: AppNotification[];
  onOpenTab: (tab: string) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  userId?: string;
  stationId?: string;
}

const CATEGORY_LABELS: { key: PushCategory; label: string }[] = [
  { key: 'stock', label: 'Stocks bas ou épuisés' },
  { key: 'tickets', label: 'Tickets prêts en retard' },
  { key: 'support', label: 'Réponses du support' },
  { key: 'fleet', label: 'Factures de flottes en retard' },
  { key: 'trial', label: 'Fin d’essai proche' },
  { key: 'cash', label: 'Écarts de caisse' },
  { key: 'cancellations', label: 'Annulations de tickets' },
  { key: 'subscription', label: 'Demandes d’abonnement' },
];

const KIND_ICON = {
  stock: PackageOpen,
  trial: BellRing,
  ready: CarFront,
  assignment: CarFront,
  support: LifeBuoy,
  fleet: BellRing,
  cash: Wallet,
  cancellation: XCircle,
  subscription: CreditCard,
};

export function NotificationsDrawer({
  notifications,
  onOpenTab,
  open: controlledOpen,
  onOpenChange,
  userId,
  stationId,
}: Props) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [showSettings, setShowSettings] = useState(false);
  const {
    history,
    read,
    unread,
    preferences,
    setPreferences,
    message,
    permission,
    loading,
    enable,
    toggleEnabled,
    sendTest,
    markRead,
    markAllRead,
  } = useNotifications(notifications, { userId, stationId });
  const visibleHistory = filter === 'unread' ? unread : history;

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Notifications${unread.length ? `, ${unread.length} non lues` : ''}`} className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white/80 text-slate-600 hover:bg-slate-50">
        <Bell className="h-5 w-5" />
        {unread.length > 0 && <span className="absolute -right-1 -top-1 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[0.625rem] font-bold text-white">{unread.length > 9 ? '9+' : unread.length}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-sm" onClick={() => setOpen(false)}>
            <motion.aside initial={{ x: 80, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 60, opacity: 0 }} onClick={(event) => event.stopPropagation()} className="ml-auto flex h-full w-full max-w-md flex-col bg-white shadow-2xl" aria-label="Historique des notifications">
              <div className="flex items-center justify-between border-b border-slate-100 p-5">
                <div><h2 className="font-display text-xl font-extrabold text-slate-900">Notifications & alertes</h2><p className="mt-1 text-xs text-slate-500">{unread.length} alerte{unread.length > 1 ? 's' : ''} non lue{unread.length > 1 ? 's' : ''} · historique local</p></div>
                <button type="button" onClick={() => setOpen(false)} aria-label="Fermer les notifications" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
              </div>

              <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <div className="flex gap-2">
                  <button type="button" onClick={() => setFilter('all')} className={`rounded-lg px-3 py-1.5 text-xs font-bold ${filter === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}>Tout</button>
                  <button type="button" onClick={() => setFilter('unread')} className={`rounded-lg px-3 py-1.5 text-xs font-bold ${filter === 'unread' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}>Non lues ({unread.length})</button>
                </div>
                <button
                  type="button"
                  aria-expanded={showSettings}
                  onClick={() => setShowSettings((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  <span>Réglages</span>
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showSettings ? 'rotate-180' : ''}`} />
                </button>
              </div>

              {showSettings && (
                <div className="border-b border-slate-100 bg-slate-50 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div><p className="text-sm font-bold text-slate-800">Alertes navigateur</p><p className="mt-0.5 text-[0.6875rem] text-slate-500">Statut : {preferences.enabled && permission === 'granted' ? 'activées' : 'désactivées'}</p></div>
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-700"><input type="checkbox" checked={preferences.enabled} onChange={(event) => void toggleEnabled(event.target.checked)} />Activer</label>
                  </div>
                  <button type="button" disabled={loading} onClick={() => void enable()} className="mt-3 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{permission === 'granted' ? 'Vérifier les alertes' : 'Autoriser les alertes'}</button>
                  {message && <p className="mt-3 rounded-lg bg-white p-2 text-[0.6875rem] leading-relaxed text-slate-600">{message}</p>}
                  <div className="mt-3 space-y-2">
                    {CATEGORY_LABELS.map((category) => <label key={category.key} className={`flex items-center justify-between gap-3 text-xs text-slate-600 ${!preferences.enabled ? 'opacity-50' : ''}`}><span>{category.label}</span><input type="checkbox" disabled={!preferences.enabled} checked={preferences[category.key]} onChange={(event) => setPreferences((previous) => ({ ...previous, [category.key]: event.target.checked }))} /></label>)}
                  </div>
                  <button type="button" onClick={() => void sendTest()} className="mt-3 text-xs font-semibold text-sky-700 underline">Envoyer une alerte de test</button>
                </div>
              )}
              <div className="flex-1 overflow-y-auto p-4">
                {visibleHistory.length === 0 ? <div className="flex h-full flex-col items-center justify-center text-center text-slate-400"><CheckCheck className="h-10 w-10" /><p className="mt-3 text-sm font-semibold text-slate-600">Aucune alerte</p><p className="mt-1 text-xs">Stock, essai, tickets, support, flottes, caisse et abonnements sont surveillés.</p></div> : <div className="space-y-2">{visibleHistory.map((notification) => {
                  const Icon = KIND_ICON[notification.kind];
                  const isRead = read.has(notification.id);
                  const active = notifications.some((item) => item.id === notification.id);
                  return <button key={notification.id} type="button" onClick={() => { markRead(notification.id); onOpenTab(notification.tab); setOpen(false); }} className={`flex w-full items-start gap-3 rounded-2xl border p-3 text-left transition-colors ${isRead ? 'border-slate-100 bg-white opacity-60' : 'border-sky-100 bg-sky-50/60 hover:bg-sky-50'}`}>
                    <span className={`mt-0.5 rounded-xl p-2 ${notification.severity === 'danger' ? 'bg-red-100 text-red-700' : notification.severity === 'warning' ? 'bg-amber-100 text-amber-700' : 'bg-sky-100 text-sky-700'}`}><Icon className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span className="text-sm font-bold text-slate-900">{notification.title}</span>{!isRead && <span className="h-2 w-2 shrink-0 rounded-full bg-sky-600" />}</span><span className="mt-1 block text-xs leading-relaxed text-slate-600">{notification.message}</span><span className="mt-2 flex items-center justify-between gap-2 text-[0.625rem] text-slate-400"><span>{new Date(notification.createdAt).toLocaleString('fr-FR')}</span><span>{active ? 'Active' : 'Archivée'}</span></span></span>
                  </button>;
                })}</div>}
              </div>
              {unread.length > 0 && <button type="button" onClick={() => markAllRead()} className="m-4 rounded-xl border border-slate-200 py-3 text-xs font-bold text-slate-600">Tout marquer comme lu</button>}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
