import { motion } from 'framer-motion';
import {
  LayoutDashboard,
  CarFront,
  ReceiptText,
  Award,
  Menu,
} from 'lucide-react';
import { MOTION_SPRING } from './MotionPrimitives';

export type MobilePrimaryTab = 'dashboard' | 'bays' | 'tickets' | 'loyalty';

interface Props {
  activeTab: string;
  showLoyalty: boolean;
  urgentBadgeCount?: number;
  onSelectTab: (tab: MobilePrimaryTab) => void;
  onOpenMenu: () => void;
}

const ITEMS: { id: MobilePrimaryTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Accueil', icon: LayoutDashboard },
  { id: 'bays', label: 'Baies', icon: CarFront },
  { id: 'tickets', label: 'Tickets', icon: ReceiptText },
  { id: 'loyalty', label: 'Fidélité', icon: Award },
];

export function MobileBottomNav({ activeTab, showLoyalty, onSelectTab, onOpenMenu }: Props) {
  const isSecondaryActive =
    activeTab !== 'dashboard' &&
    activeTab !== 'bays' &&
    activeTab !== 'tickets' &&
    activeTab !== 'loyalty';

  const visibleItems = showLoyalty ? ITEMS : ITEMS.filter((item) => item.id !== 'loyalty');

  return (
    <nav
      aria-label="Navigation principale mobile"
      className="fixed bottom-0 inset-x-0 z-30 lg:hidden bottom-nav-glass pb-safe px-2 pt-1.5 no-print"
    >
      <div className={`mx-auto grid max-w-md gap-1 ${showLoyalty ? 'grid-cols-5' : 'grid-cols-4'}`}>
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative flex flex-col items-center justify-center rounded-2xl py-2 min-h-[50px] transition-colors ${
                active ? 'text-sky-700' : 'text-slate-500 active:text-slate-900'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mobile-bottom-active"
                  transition={MOTION_SPRING}
                  className="absolute inset-x-1 inset-y-0.5 rounded-2xl bg-sky-50 border border-sky-200/80 shadow-sm"
                />
              )}
              <Icon className="relative z-10 h-5 w-5" />
              <span className="relative z-10 mt-0.5 text-[0.625rem] font-bold tracking-tight whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onOpenMenu}
          className={`relative flex flex-col items-center justify-center rounded-2xl py-2 min-h-[50px] transition-colors ${
            isSecondaryActive ? 'text-sky-700' : 'text-slate-500 active:text-slate-900'
          }`}
        >
          {isSecondaryActive && (
            <motion.span
              layoutId="mobile-bottom-active"
              transition={MOTION_SPRING}
              className="absolute inset-x-1 inset-y-0.5 rounded-2xl bg-sky-50 border border-sky-200/80 shadow-sm"
            />
          )}
          <Menu className="relative z-10 h-5 w-5" />
          <span className="relative z-10 mt-0.5 text-[0.625rem] font-bold tracking-tight whitespace-nowrap">
            Plus
          </span>
        </button>
      </div>
    </nav>
  );
}
