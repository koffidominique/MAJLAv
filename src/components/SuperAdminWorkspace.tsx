import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  CreditCard,
  KeyRound,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import type { ManagerInvite, PaymentIntent, SupportStatus, WashTicket } from '../types';
import { SuperAdminView, type SuperAdminViewProps } from './SuperAdminView';
import { AuditLogView } from './AuditLogView';
import { WebmasterPasswordSettings } from './WebmasterPasswordSettings';
import { SuperAdminDashboard } from './superadmin/Dashboard';
import { SuperAdminClientsStations } from './superadmin/ClientsStations';
import { SuperAdminPaymentOverview } from './superadmin/PaymentOverview';
import { SuperAdminAccessCenter } from './superadmin/AccessCenter';
import { GlobalCatalogManager } from './superadmin/GlobalCatalogManager';
import { ThemeToggle } from './ThemeToggle';
import { Badge, Panel, SUPPORT_STATUS_LABELS } from './superadmin/ui';
import { SeasonalCampaignManager } from '../features/seasonal-experience/SeasonalCampaignManager';

export type SuperAdminTab = 'dashboard' | 'clients' | 'payments' | 'support' | 'audit' | 'access' | 'password' | 'seasonal' | 'catalog';

export interface SuperAdminWorkspaceProps extends Omit<SuperAdminViewProps, 'initialTab' | 'embedded'> {
  initialTab?: SuperAdminTab;
  onTabChange?: (tab: SuperAdminTab) => void;
  paymentIntents?: PaymentIntent[];
  managerInvites?: ManagerInvite[];
  tickets?: WashTicket[];
}

export function SuperAdminWorkspace(props: SuperAdminWorkspaceProps) {
  const {
    initialTab = 'dashboard',
    onTabChange,
    paymentIntents = [],
    managerInvites = [],
    tickets = [],
    ...legacyProps
  } = props;
  const [tab, setTab] = useState<SuperAdminTab>(initialTab);
  const [supportQuery, setSupportQuery] = useState('');
  const [supportStatus, setSupportStatus] = useState<'all' | SupportStatus>('all');
  useEffect(() => setTab(initialTab), [initialTab]);
  const selectTab = (next: SuperAdminTab) => {
    setTab(next);
    onTabChange?.(next);
  };

  const {
    users,
    stations,
    requests,
    supportTickets,
    auditEntries = [],
    cashReferences = [],
    currentUser,
    nowMs,
    onUpdateUserStatus,
    onExtendTrial,
    onUpdatePassword,
  } = legacyProps;
  const pendingRequests = requests.filter((request) => request.status === 'pending');
  const openSupport = supportTickets.filter((ticket) => ticket.status !== 'resolved');
  const filteredSupportTickets = useMemo(() => {
    const normalized = supportQuery.trim().toLocaleLowerCase('fr-FR');
    return supportTickets
      .filter((ticket) => supportStatus === 'all' || ticket.status === supportStatus)
      .filter((ticket) => {
        if (!normalized) return true;
        return [ticket.subject, ticket.ownerName, ticket.stationName, ...ticket.messages.map((message) => message.body)]
          .join(' ')
          .toLocaleLowerCase('fr-FR')
          .includes(normalized);
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [supportTickets, supportQuery, supportStatus]);
  const navItems: Array<{ id: SuperAdminTab; label: string; icon: ReactNode; count?: number }> = [
    { id: 'dashboard', label: 'Supervision', icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'clients', label: 'Clients & stations', icon: <Users className="h-4 w-4" />, count: users.length },
    { id: 'payments', label: 'Paiements', icon: <CreditCard className="h-4 w-4" />, count: pendingRequests.length },
    { id: 'support', label: 'Support', icon: <LifeBuoy className="h-4 w-4" />, count: openSupport.length },
    { id: 'audit', label: 'Audit', icon: <ShieldCheck className="h-4 w-4" />, count: auditEntries.length },
    { id: 'access', label: 'Accès & rôles', icon: <KeyRound className="h-4 w-4" /> },
    { id: 'catalog', label: 'Catalogue global', icon: <Layers className="h-4 w-4" /> },
    { id: 'seasonal', label: 'Animations événementielles', icon: <Sparkles className="h-4 w-4" /> },
    { id: 'password', label: 'Mot de passe', icon: <Lock className="h-4 w-4" /> },
  ];

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-sky-700"><ShieldCheck className="h-4 w-4" />Administration centrale · LavePro CI</div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">Espace Webmaster</h1>
          <p className="mt-1 text-sm text-slate-500">Supervision, clients, paiements et sécurité du réseau.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ThemeToggle variant="pill" />
          {currentUser && <Badge tone="violet">{currentUser.fullName} · Webmaster</Badge>}
        </div>
      </div>

      <nav aria-label="Navigation Superadmin" className="flex w-full min-w-0 max-w-full gap-2 overflow-x-auto overscroll-x-contain rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => selectTab(item.id)}
            aria-current={tab === item.id ? 'page' : undefined}
            className={`inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${tab === item.id ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.count !== undefined && <span className={`rounded-full px-2 py-0.5 text-[0.625rem] ${tab === item.id ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-600'}`}>{item.count}</span>}
          </button>
        ))}
      </nav>

      {tab === 'dashboard' && (
        <SuperAdminDashboard
          users={users}
          stations={stations}
          tickets={tickets}
          requests={requests}
          supportTickets={supportTickets}
          paymentIntents={paymentIntents}
          auditEntries={auditEntries}
          cashReferences={cashReferences}
          nowMs={nowMs}
          onNavigate={(next) => selectTab(next)}
        />
      )}

      {tab === 'clients' && (
        <SuperAdminClientsStations
          users={users}
          stations={stations}
          requests={requests}
          nowMs={nowMs}
          onUpdateUserStatus={onUpdateUserStatus}
          onExtendTrial={onExtendTrial}
          onOpenPayments={() => selectTab('payments')}
        />
      )}

      {tab === 'payments' && (
        <div className="min-w-0 space-y-6">
          <SuperAdminPaymentOverview
            paymentIntents={paymentIntents}
            cashReferences={cashReferences}
            users={users}
            nowMs={nowMs}
          />
          <Panel className="overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="font-display text-base font-bold text-slate-900">Demandes d’abonnement & validations</h2>
              <p className="mt-1 text-xs text-slate-500">Traitez les demandes, émettez les références cash et conservez le workflow de revue existant.</p>
            </div>
            <div className="p-4 sm:p-5">
              <SuperAdminView {...legacyProps} embedded initialTab="requests" />
            </div>
          </Panel>
        </div>
      )}

      {tab === 'support' && (
        <div className="min-w-0 space-y-4">
          <Panel className="p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_200px]">
              <label className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input type="search" value={supportQuery} onChange={(event) => setSupportQuery(event.target.value)} placeholder="Sujet, client, station ou message…" className="min-h-[44px] w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-sky-600" />
              </label>
              <select value={supportStatus} onChange={(event) => setSupportStatus(event.target.value as 'all' | SupportStatus)} className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm outline-none focus:border-sky-600">
                <option value="all">Tous les statuts</option>
                {(Object.keys(SUPPORT_STATUS_LABELS) as SupportStatus[]).map((status) => <option key={status} value={status}>{SUPPORT_STATUS_LABELS[status]}</option>)}
              </select>
            </div>
          </Panel>
          <Panel className="overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="font-display text-base font-bold text-slate-900">Centre de support</h2>
              <p className="mt-1 text-xs text-slate-500">Répondez aux clients et mettez à jour le statut de leurs conversations. {filteredSupportTickets.length} conversation(s) affichée(s).</p>
            </div>
            <div className="p-4 sm:p-5">
              <SuperAdminView {...legacyProps} supportTickets={filteredSupportTickets} embedded initialTab="support" />
            </div>
          </Panel>
        </div>
      )}

      {tab === 'audit' && (currentUser ? (
        <AuditLogView entries={auditEntries} stations={stations} currentUser={currentUser} />
      ) : (
        <Panel className="p-6 text-sm text-slate-500">Une session administrateur est requise pour ouvrir le journal.</Panel>
      ))}

      {tab === 'access' && <SuperAdminAccessCenter users={users} managerInvites={managerInvites} />}

      {tab === 'password' && <WebmasterPasswordSettings onUpdatePassword={onUpdatePassword} />}

      {tab === 'catalog' && (currentUser?.role === 'super_admin' ? (
        <GlobalCatalogManager />
      ) : (
        <Panel className="p-6 text-sm text-rose-700">Une session SuperAdmin est requise pour gérer le catalogue global.</Panel>
      ))}

      {tab === 'seasonal' && (currentUser?.role === 'super_admin' ? (
        <SeasonalCampaignManager currentUser={currentUser} />
      ) : (
        <Panel className="p-6 text-sm text-rose-700">Une session SuperAdmin est requise pour gérer les campagnes.</Panel>
      ))}
    </div>
  );
}
