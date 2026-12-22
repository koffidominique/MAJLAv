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
  Building2,
  Settings2,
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
  const navGroups: Array<{ label: string; icon: ReactNode; items: Array<{ id: SuperAdminTab; label: string; icon: ReactNode; count?: number }> }> = [
    {
      label: 'Pilotage', icon: <LayoutDashboard className="h-4 w-4" />,
      items: [{ id: 'dashboard', label: 'Vue d’ensemble', icon: <LayoutDashboard className="h-4 w-4" /> }],
    },
    {
      label: 'Activité', icon: <Building2 className="h-4 w-4" />,
      items: [
        { id: 'clients', label: 'Clients & stations', icon: <Users className="h-4 w-4" />, count: users.length },
        { id: 'payments', label: 'Abonnements & paiements', icon: <CreditCard className="h-4 w-4" />, count: pendingRequests.length },
        { id: 'support', label: 'Centre de support', icon: <LifeBuoy className="h-4 w-4" />, count: openSupport.length },
      ],
    },
    {
      label: 'Configuration', icon: <Settings2 className="h-4 w-4" />,
      items: [
        { id: 'catalog', label: 'Catalogue global', icon: <Layers className="h-4 w-4" /> },
        { id: 'seasonal', label: 'Campagnes saisonnières', icon: <Sparkles className="h-4 w-4" /> },
      ],
    },
    {
      label: 'Sécurité', icon: <ShieldCheck className="h-4 w-4" />,
      items: [
        { id: 'access', label: 'Accès & rôles', icon: <KeyRound className="h-4 w-4" /> },
        { id: 'audit', label: 'Journal d’audit', icon: <ShieldCheck className="h-4 w-4" />, count: auditEntries.length },
        { id: 'password', label: 'Mon mot de passe', icon: <Lock className="h-4 w-4" /> },
      ],
    },
  ];
  const currentPage = navGroups.flatMap((group) => group.items).find((item) => item.id === tab);
  const pageDescriptions: Record<SuperAdminTab, string> = {
    dashboard: 'Indicateurs clés et activité récente du réseau.',
    clients: 'Gérez les comptes, les stations et les périodes d’essai.',
    payments: 'Suivez les encaissements et traitez les demandes d’abonnement.',
    support: 'Répondez aux demandes et suivez leur résolution.',
    audit: 'Consultez les opérations sensibles et filtrez leur historique.',
    access: 'Contrôlez les comptes, invitations et permissions.',
    password: 'Sécurisez les identifiants de votre compte administrateur.',
    seasonal: 'Planifiez les campagnes et expériences événementielles.',
    catalog: 'Administrez le catalogue de services partagé aux stations.',
  };

  return (
    <div className="min-w-0 space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="min-w-0">
          <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-sky-50 px-3 py-1 text-[0.6875rem] font-bold uppercase tracking-[0.12em] text-sky-800"><ShieldCheck className="h-3.5 w-3.5" /> Console d’administration</div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">{currentPage?.label ?? 'Espace Webmaster'}</h1>
          <p className="mt-1 text-sm text-slate-500">{pageDescriptions[tab]}</p>
        </div>
        {currentUser && <Badge tone="violet">{currentUser.fullName} · Webmaster</Badge>}
      </header>

      <div className="grid min-w-0 gap-5 lg:grid-cols-[235px_minmax(0,1fr)] lg:items-start">
        <div className="lg:hidden rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <label htmlFor="webmaster-mobile-menu" className="mb-1.5 block text-[0.65rem] font-extrabold uppercase tracking-[0.14em] text-slate-500">Menu Webmaster</label>
          <select
            id="webmaster-mobile-menu"
            value={tab}
            onChange={(event) => selectTab(event.target.value as SuperAdminTab)}
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-100"
          >
            {navGroups.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.items.map((item) => <option key={item.id} value={item.id}>{item.label}{item.count !== undefined ? ` · ${item.count}` : ''}</option>)}
              </optgroup>
            ))}
          </select>
        </div>

        <nav aria-label="Menu Webmaster" className="hidden min-w-0 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm lg:sticky lg:top-4 lg:block lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
          {navGroups.map((group) => (
            <section key={group.label} className="mb-2 last:mb-0">
              <h2 className="flex items-center gap-2 px-3 pb-1 pt-3 text-[0.625rem] font-extrabold uppercase tracking-[0.14em] text-slate-400">
                {group.icon}<span>{group.label}</span>
              </h2>
              <div className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
                {group.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTab(item.id)}
                    aria-current={tab === item.id ? 'page' : undefined}
                    className={`inline-flex min-h-10 shrink-0 items-center gap-2.5 rounded-xl px-3 text-left text-xs font-bold transition-colors lg:w-full ${tab === item.id ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'}`}
                  >
                    <span className={tab === item.id ? 'text-sky-300' : 'text-slate-400'}>{item.icon}</span>
                    <span className="whitespace-nowrap lg:whitespace-normal">{item.label}</span>
                    {item.count !== undefined && <span className={`ml-auto rounded-full px-2 py-0.5 text-[0.625rem] ${tab === item.id ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-600'}`}>{item.count}</span>}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </nav>

        <section className="min-w-0 space-y-6">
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
        </section>
      </div>
    </div>
  );
}
