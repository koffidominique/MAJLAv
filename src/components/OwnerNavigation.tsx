import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  LayoutDashboard,
  CarFront,
  ReceiptText,
  Award,
  Users,
  Wallet,
  CreditCard,
  LifeBuoy,
  ShieldCheck,
  Settings2,
  WalletCards,
  Building2,
  FileBarChart,
  Clock,
  TrendingUp,
  LogOut,
  ChevronDown,
  X,
} from 'lucide-react';
import type { UserAccount, PlanDefinition, Station } from '../types';
import type { OwnerTab } from '../router';
import { hasPermissionForTab } from '../lib/permissions';
import { EmailAvatar } from './EmailAvatar';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeToggle } from './ThemeToggle';
import { MOTION_SPRING } from './MotionPrimitives';
import { DEFAULT_APP_NAME, getAccentPalette, resolveStationBranding } from '../lib/branding';

export const OWNER_NAV_ITEMS: { id: OwnerTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
  { id: 'bays', label: 'Baies', icon: CarFront },
  { id: 'tickets', label: 'Tickets', icon: ReceiptText },
  { id: 'cash', label: 'Caisse', icon: WalletCards },
  { id: 'loyalty', label: 'Fidélité', icon: Award },
  { id: 'team', label: 'Équipe', icon: Users },
  { id: 'pricing', label: 'Services', icon: ReceiptText },
  { id: 'finance', label: 'Stocks & Achats', icon: Wallet },
  { id: 'fleets', label: 'Flottes', icon: Building2 },
  { id: 'payroll', label: 'Paie', icon: Wallet },
  { id: 'attendance', label: 'Présences', icon: Clock },
  { id: 'performance', label: 'Performance', icon: TrendingUp },
  { id: 'reports', label: 'Rapports', icon: FileBarChart },
  { id: 'subscription', label: 'Abonnement', icon: CreditCard },
  { id: 'audit', label: 'Historique', icon: ShieldCheck },
  { id: 'support', label: 'Support', icon: LifeBuoy },
  { id: 'settings', label: 'Paramètres', icon: Settings2 },
];

const ESSENTIAL_IDS = new Set<OwnerTab>([
  'dashboard',
  'bays',
  'tickets',
  'cash',
  'loyalty',
  'team',
  'pricing',
]);

const SETTINGS_ID: OwnerTab = 'settings';

export function getVisibleOwnerNavItems(user: UserAccount, plan: PlanDefinition) {
  return OWNER_NAV_ITEMS
    .filter((item) => hasPermissionForTab(user, plan, item.id))
    .map((item) =>
      item.id === 'payroll' && !plan.hasCommissions
        ? { ...item, label: 'Paie & Invitations' }
        : item
    );
}

export interface OwnerNavigationProps {
  variant: 'desktop' | 'mobile';
  plan: PlanDefinition;
  userStations: Station[];
  stationId: string;
  setSelectedStationId: (id: string) => void;
  activeTab: OwnerTab;
  setActiveTab: (tab: OwnerTab) => void;
  currentUser: UserAccount;
  handleLogout: () => void;
  setMobileMenuOpen: (open: boolean) => void;
}

export function OwnerNavigation({
  variant,
  plan,
  userStations,
  stationId,
  setSelectedStationId,
  activeTab,
  setActiveTab,
  currentUser,
  handleLogout,
  setMobileMenuOpen,
}: OwnerNavigationProps) {
  const navItems = getVisibleOwnerNavItems(currentUser, plan);
  const essentialItems = navItems.filter((item) => ESSENTIAL_IDS.has(item.id));
  const moreItems = navItems.filter(
    (item) => !ESSENTIAL_IDS.has(item.id) && item.id !== SETTINGS_ID
  );
  const settingsItem = navItems.find((item) => item.id === SETTINGS_ID);
  const isActiveInMore = moreItems.some((item) => item.id === activeTab);

  const [moreOpen, setMoreOpen] = useState(isActiveInMore);

  useEffect(() => {
    if (isActiveInMore) setMoreOpen(true);
  }, [isActiveInMore]);

  const activeStation = userStations.find((st) => st.id === stationId) ?? userStations[0] ?? null;
  const branding = resolveStationBranding(activeStation);
  const appName = branding.appName?.trim() || DEFAULT_APP_NAME;
  const subtitle = branding.tagline?.trim() || `Plan ${plan.name}`;
  const accent = getAccentPalette(branding.accentColor);

  const renderDesktopItem = (item: (typeof navItems)[number]) => {
    const Icon = item.icon;
    const active = activeTab === item.id;
    return (
      <motion.button
        key={item.id}
        type="button"
        whileHover={{ x: 3 }}
        whileTap={{ scale: 0.97 }}
        transition={MOTION_SPRING}
        onClick={() => setActiveTab(item.id)}
        className={`relative w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
          active ? 'text-white' : 'text-slate-300 hover:text-white'
        }`}
      >
        {active && (
          <motion.span
            layoutId="owner-active-nav"
            transition={MOTION_SPRING}
            className="absolute inset-0 rounded-xl border"
            style={{
              background: `linear-gradient(90deg, ${accent.gradientFrom}, ${accent.gradientTo})`,
              borderColor: accent.border,
              boxShadow: `0 10px 22px -10px ${accent.shadow}`,
            }}
          />
        )}
        <Icon className="relative z-10 h-4 w-4 shrink-0" />
        <span className="relative z-10 truncate">{item.label}</span>
      </motion.button>
    );
  };

  const renderMobileItem = (item: (typeof navItems)[number]) => {
    const Icon = item.icon;
    const active = activeTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          setActiveTab(item.id);
          setMobileMenuOpen(false);
        }}
        className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-medium min-h-[46px] ${
          active ? 'text-white shadow-md' : 'text-slate-300 hover:bg-white/10'
        }`}
        style={
          active
            ? {
                background: `linear-gradient(90deg, ${accent.gradientFrom}, ${accent.gradientTo})`,
              }
            : undefined
        }
      >
        <Icon className="h-4 w-4 shrink-0" />
        {item.label}
      </button>
    );
  };

  if (variant === 'desktop') {
    return (
      <aside className="hidden lg:flex w-64 flex-col sidebar-obsidian text-white shrink-0 no-print">
        <div className="px-5 py-5 border-b border-white/10 flex items-center gap-3">
          {branding.logoDataUrl && (
            <img
              src={branding.logoDataUrl}
              alt={appName}
              className="h-9 w-9 shrink-0 rounded-xl border border-white/20 object-cover bg-white/10"
            />
          )}
          <div className="min-w-0">
            <span className="block truncate font-display text-lg font-extrabold tracking-tight">
              {appName}
            </span>
            <p className="truncate text-xs text-sky-300 mt-0.5">{subtitle}</p>
          </div>
        </div>

        {/* Sélecteur de station affiché uniquement si plusieurs stations */}
        {userStations.length > 1 && (
          <div className="px-4 pt-4">
            <label className="block text-[0.6875rem] font-medium text-slate-400 mb-1 px-1">
              Station active
            </label>
            <select
              value={stationId}
              onChange={(e) => setSelectedStationId(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-white/8 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-sky-400"
            >
              {userStations.map((st) => (
                <option key={st.id} value={st.id} className="text-slate-900">
                  {st.name} · {st.commune}
                </option>
              ))}
            </select>
          </div>
        )}

        <nav className="flex-1 overflow-y-auto p-4 space-y-1">
          {essentialItems.map(renderDesktopItem)}

          {moreItems.length > 0 && (
            <div className="pt-2">
              <button
                type="button"
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen((prev) => !prev)}
                className="w-full flex items-center justify-between rounded-xl px-3.5 py-2 text-xs font-semibold uppercase tracking-wide text-slate-400 hover:bg-white/5 hover:text-slate-200 transition-colors"
              >
                <span>Plus d’outils</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${moreOpen ? 'rotate-180' : ''}`}
                />
              </button>
              {moreOpen && <div className="mt-1 space-y-1">{moreItems.map(renderDesktopItem)}</div>}
            </div>
          )}

          {settingsItem && <div className="pt-2">{renderDesktopItem(settingsItem)}</div>}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2.5">
          <div className="flex items-center gap-3 pb-1">
            <EmailAvatar
              email={currentUser.email}
              name={currentUser.fullName}
              size={96}
              className="h-9 w-9 rounded-full object-cover border border-white/20"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold truncate">{currentUser.fullName}</p>
              <p className="text-[0.6875rem] text-slate-400 truncate">{currentUser.city}</p>
            </div>
          </div>
          <ThemeToggle variant="sidebar" />
          <PWAInstallButton variant="sidebar" />
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
          >
            <LogOut className="h-3.5 w-3.5" />
            Déconnexion
          </button>
        </div>
      </aside>
    );
  }

  return (
    <motion.aside
      initial={{ x: '-100%' }}
      animate={{ x: 0 }}
      exit={{ x: '-100%' }}
      transition={MOTION_SPRING}
      className="relative z-10 w-72 max-w-[82vw] sidebar-obsidian text-white flex flex-col pt-safe pb-safe"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {branding.logoDataUrl && (
            <img
              src={branding.logoDataUrl}
              alt={appName}
              className="h-8 w-8 shrink-0 rounded-lg border border-white/20 object-cover bg-white/10"
            />
          )}
          <div className="min-w-0">
            <span className="block truncate font-display text-lg font-extrabold">{appName}</span>
            <p className="truncate text-[0.6875rem] text-sky-300">{subtitle}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Fermer le menu"
          className="rounded-xl p-2 text-slate-300 hover:bg-white/10 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {userStations.length > 1 && (
        <div className="px-4 pt-3">
          <label className="block text-[0.6875rem] font-medium text-slate-400 mb-1 px-1">
            Station active
          </label>
          <select
            value={stationId}
            onChange={(e) => setSelectedStationId(e.target.value)}
            className="w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2.5 text-xs font-semibold text-white outline-none focus:border-sky-400"
          >
            {userStations.map((st) => (
              <option key={st.id} value={st.id} className="text-slate-900">
                {st.name} · {st.commune}
              </option>
            ))}
          </select>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto p-4 space-y-1">
        {essentialItems.map(renderMobileItem)}

        {moreItems.length > 0 && (
          <div className="pt-2">
            <button
              type="button"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((prev) => !prev)}
              className="w-full flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-400 hover:bg-white/5 hover:text-slate-200"
            >
              <span>Plus d’outils</span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${moreOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {moreOpen && <div className="mt-1 space-y-1">{moreItems.map(renderMobileItem)}</div>}
          </div>
        )}

        {settingsItem && <div className="pt-2">{renderMobileItem(settingsItem)}</div>}
      </nav>

      <div className="p-4 border-t border-white/10 space-y-2.5">
        <div className="flex items-center gap-3 pb-1">
          <EmailAvatar
            email={currentUser.email}
            name={currentUser.fullName}
            size={96}
            className="h-9 w-9 rounded-full object-cover border border-white/20"
          />
          <div className="min-w-0">
            <p className="text-xs font-semibold truncate">{currentUser.fullName}</p>
            <p className="text-[0.6875rem] text-slate-400 truncate">{currentUser.city}</p>
          </div>
        </div>
        <ThemeToggle variant="sidebar" />
        <PWAInstallButton variant="sidebar" />
        <button
          type="button"
          onClick={handleLogout}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
        >
          <LogOut className="h-3.5 w-3.5" />
          Déconnexion
        </button>
      </div>
    </motion.aside>
  );
}
