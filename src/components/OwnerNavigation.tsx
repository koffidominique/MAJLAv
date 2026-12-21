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
  LogOut,
  X,
} from 'lucide-react';
import type { UserAccount, PlanDefinition, Station } from '../types';
import type { OwnerTab } from '../router';
import { EmailAvatar } from './EmailAvatar';
import { PWAInstallButton } from './PWAInstallButton';
import { MOTION_SPRING } from './MotionPrimitives';

export const OWNER_NAV_ITEMS: { id: OwnerTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
    { id: 'bays', label: 'Baies', icon: CarFront },
    { id: 'tickets', label: 'Tickets', icon: ReceiptText },
    { id: 'fleets', label: 'Flottes', icon: Building2 },
    { id: 'loyalty', label: 'Fidélité', icon: Award },
    { id: 'team', label: 'Équipe & Gérant', icon: Users },
    { id: 'payroll', label: 'Commissions & Paie', icon: Wallet },
    { id: 'pricing', label: 'Formules & Tarifs', icon: ReceiptText },
    { id: 'finance', label: 'Caisse & Stocks', icon: Wallet },
    { id: 'cash', label: 'Caisse journalière', icon: WalletCards },
    { id: 'reports', label: 'Rapports', icon: FileBarChart },
    { id: 'subscription', label: 'Abonnement', icon: CreditCard },
    { id: 'support', label: 'Support', icon: LifeBuoy },
    { id: 'audit', label: 'Journal d’audit', icon: ShieldCheck },
    { id: 'settings', label: 'Paramètres', icon: Settings2 },
];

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
  const navItems = OWNER_NAV_ITEMS;

  if (variant === 'desktop') {
    return (
        <aside className="hidden lg:flex w-64 flex-col sidebar-obsidian text-white shrink-0 no-print">
          <div className="px-6 py-5 border-b border-white/10">
            <span className="font-display text-lg font-extrabold tracking-tight">LavePro CI</span>
            <p className="text-xs text-sky-300 mt-0.5">Plan {plan.name}</p>
          </div>

          {/* Station switcher (multi-station Pro) */}
          {userStations.length > 0 && (
            <div className="px-4 pt-4">
              <label className="block text-[11px] font-medium text-slate-400 mb-1 px-1">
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

          <nav className="flex-1 overflow-y-auto p-4 space-y-1.5">
            {navItems.map((item) => {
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
                      className="absolute inset-0 rounded-xl bg-gradient-to-r from-sky-600 to-sky-500 shadow-lg shadow-sky-600/35 border border-sky-400/40"
                    />
                  )}
                  <Icon className="relative z-10 h-4 w-4 shrink-0" />
                  <span className="relative z-10 truncate">{item.label}</span>
                </motion.button>
              );
            })}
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
              <p className="text-[11px] text-slate-400 truncate">{currentUser.city}</p>
            </div>
          </div>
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
              <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
                <div>
                  <span className="font-display text-lg font-extrabold">LavePro CI</span>
                  <p className="text-[11px] text-sky-300">Plan {plan.name}</p>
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
              {userStations.length > 0 && (
                <div className="px-4 pt-3">
                  <label className="block text-[11px] font-medium text-slate-400 mb-1 px-1">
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
                {navItems.map((item) => {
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
                        active ? 'bg-sky-600 text-white shadow-md' : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {item.label}
                    </button>
                  );
                })}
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
                    <p className="text-[11px] text-slate-400 truncate">{currentUser.city}</p>
                  </div>
                </div>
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
