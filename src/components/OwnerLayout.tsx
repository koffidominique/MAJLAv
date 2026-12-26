import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Menu, ScanLine, Plus, WifiOff, Zap } from 'lucide-react';
import type { ReactNode } from 'react';
import type { AppTheme } from '../store/app/types';
import type { UserAccount, PlanDefinition, Station, Bay, WashTicket, DailyTask } from '../types';
import type { AppNotification } from '../lib/p2';
import type { OwnerTab } from '../router';
import type { useDatabaseSyncBridge } from '../hooks/useDatabaseSyncBridge';
import { NotificationsDrawer } from './NotificationsDrawer';
import { OfflineSyncPanel } from './OfflineSyncPanel';
import { PWAInstallButton } from './PWAInstallButton';
import { TrialCountdownBar } from './TrialCountdownBar';
import { UrgentTasksStack } from './UrgentTasksStack';
import { MobileBottomNav } from './MobileBottomNav';
import { MOTION_SPRING } from './MotionPrimitives';
import { getVisibleOwnerNavItems, OwnerNavigation } from './OwnerNavigation';
import { PowerUpDock, loadPowerUpPrefs, savePowerUpPrefs } from './PowerUpDock';
import { ThemeToggle } from './ThemeToggle';
import { PracticalGuideButton } from './guide/PracticalGuideButton';
import { SeasonalExperience } from '../features/seasonal-experience/components/SeasonalExperience';
import { DEFAULT_APP_NAME, getAccentPalette, resolveStationBranding } from '../lib/branding';
import { useEffect, useState } from 'react';

type OfflineSync = ReturnType<typeof useDatabaseSyncBridge>['offlineSync'];

export interface OwnerLayoutProps {
  theme: AppTheme;
  plan: PlanDefinition;
  userStations: Station[];
  stationId: string;
  setSelectedStationId: (id: string) => void;
  activeTab: OwnerTab;
  setActiveTab: (tab: OwnerTab) => void;
  currentUser: UserAccount;
  handleLogout: () => void;
  mobileMenuOpen: boolean;
  setMobileMenuOpen: (open: boolean) => void;
  activeStation: Station | null;
  setScannerOpen: (open: boolean) => void;
  notifications: AppNotification[];
  notificationsOpen: boolean;
  setNotificationsOpen: (open: boolean) => void;
  offlineSync: OfflineSync;
  setNewTicketOpen: (open: boolean) => void;
  nowMs: number;
  stationTasks: DailyTask[];
  stationBays: Bay[];
  stationTickets: WashTicket[];
  handleCompleteTask: (id: string) => void;
  onPowerUpToast?: (label: string, sublabel: string) => void;
  children: ReactNode;
  overlays: ReactNode;
}

export function OwnerLayout({
  theme,
  plan,
  userStations,
  stationId,
  setSelectedStationId,
  activeTab,
  setActiveTab,
  currentUser,
  handleLogout,
  mobileMenuOpen,
  setMobileMenuOpen,
  activeStation,
  setScannerOpen,
  notifications,
  notificationsOpen,
  setNotificationsOpen,
  offlineSync,
  setNewTicketOpen,
  nowMs,
  stationTasks,
  stationBays,
  stationTickets,
  handleCompleteTask,
  onPowerUpToast,
  children,
  overlays,
}: OwnerLayoutProps) {
  const navItems = getVisibleOwnerNavItems(currentUser, plan);
  const branding = resolveStationBranding(activeStation);
  const appName = branding.appName?.trim() || DEFAULT_APP_NAME;
  const [syncPanelOpen, setSyncPanelOpen] = useState(false);
  const [powerUpPrefs, setPowerUpPrefs] = useState(() => loadPowerUpPrefs(currentUser.id));
  const accent = getAccentPalette(branding.accentColor);

  useEffect(() => {
    setPowerUpPrefs(loadPowerUpPrefs(currentUser.id));
  }, [currentUser.id]);

  const updatePowerUpPrefs = (next: { visible: boolean; expanded: boolean }) => {
    setPowerUpPrefs(next);
    savePowerUpPrefs(currentUser.id, next);
  };

  const togglePowerUpVisibility = () => {
    const nextVisible = !powerUpPrefs.visible;
    updatePowerUpPrefs({ visible: nextVisible, expanded: false });
    if (!nextVisible) {
      onPowerUpToast?.('PowerUp masqué', 'Réactivez-le à tout moment via l’icône éclair en haut.');
    } else {
      onPowerUpToast?.('PowerUp affiché', 'Vos actions rapides sont prêtes (Alt+P pour déplier).');
    }
  };

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.title = appName === DEFAULT_APP_NAME
      ? 'LavePro CI — ERP Station de Lavage'
      : `${appName} — Gestion Station`;
  }, [appName]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen canvas-futuristic flex text-slate-900" data-theme={theme}>
        {/* Desktop Obsidian Sidebar */}
        <OwnerNavigation
          variant="desktop"
          plan={plan}
          userStations={userStations}
          stationId={stationId}
          setSelectedStationId={setSelectedStationId}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          currentUser={currentUser}
          handleLogout={handleLogout}
          setMobileMenuOpen={setMobileMenuOpen}
        />

      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 lg:hidden flex"
          >
            <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs" onClick={() => setMobileMenuOpen(false)} />
          <OwnerNavigation
            variant="mobile"
            plan={plan}
            userStations={userStations}
            stationId={stationId}
            setSelectedStationId={setSelectedStationId}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            currentUser={currentUser}
            handleLogout={handleLogout}
            setMobileMenuOpen={setMobileMenuOpen}
          />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Glass Top Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 py-2.5 sm:py-3.5 pt-safe surface-glass no-print">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-xl p-2 text-slate-600 hover:bg-slate-100 min-h-[40px] min-w-[40px] inline-flex items-center justify-center"
              aria-label="Menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2.5">
              {branding.logoDataUrl && (
                <img
                  src={branding.logoDataUrl}
                  alt={appName}
                  className="hidden sm:block h-8 w-8 shrink-0 rounded-lg border border-slate-200 object-cover"
                />
              )}
              <div className="min-w-0">
                <p className="hidden sm:block text-[0.6875rem] font-medium text-slate-500 truncate leading-none">
                  {activeStation?.name ?? appName}
                </p>
                <p className="text-sm font-extrabold text-slate-900 truncate leading-tight">
                  {navItems.find((n) => n.id === activeTab)?.label}
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <PracticalGuideButton
              guideId={activeTab}
              compact
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white/80 text-slate-600 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
            />
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              aria-label="Scanner une plaque ou un QR ticket"
              title="Scanner plaque / QR"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white/80 text-slate-600 hover:bg-slate-50"
            >
              <ScanLine className="h-5 w-5" />
            </button>
            <NotificationsDrawer
              notifications={notifications}
              onOpenTab={(tab) => setActiveTab(tab as OwnerTab)}
              open={notificationsOpen}
              onOpenChange={setNotificationsOpen}
              userId={currentUser?.id}
              stationId={activeStation?.id}
            />
            <button
              type="button"
              onClick={togglePowerUpVisibility}
              aria-pressed={powerUpPrefs.visible}
              aria-label={powerUpPrefs.visible ? 'Masquer PowerUp' : 'Afficher PowerUp'}
              title={powerUpPrefs.visible ? 'Masquer la barre PowerUp' : 'Afficher la barre PowerUp'}
              className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                powerUpPrefs.visible
                  ? 'border-amber-300/80 bg-amber-50 text-amber-600 hover:bg-amber-100'
                  : 'border-slate-200 bg-white/80 text-slate-400 hover:bg-slate-50 hover:text-slate-700'
              }`}
            >
              <Zap className={`h-4 w-4 ${powerUpPrefs.visible ? 'fill-current' : ''}`} />
            </button>
            <ThemeToggle variant="icon" />
            <PWAInstallButton variant="header" compact />
            <OfflineSyncPanel
              isOnline={offlineSync.isOnline}
              pendingCount={offlineSync.pendingCount}
              pendingItems={offlineSync.pendingItems}
              recentItems={offlineSync.recentItems}
              syncing={offlineSync.syncing}
              lastSyncedAt={offlineSync.lastSyncedAt}
              lastSavedAt={offlineSync.lastSavedAt}
              storageEngine={offlineSync.storageEngine}
              isPersistent={offlineSync.isPersistent}
              open={syncPanelOpen}
              onOpenChange={setSyncPanelOpen}
              onSyncNow={() => void offlineSync.syncNow(false)}
              onRetryItem={(id) => void offlineSync.retryItem(id)}
              onRetryAllFailed={() => void offlineSync.retryAllFailed()}
              onDiscardItem={(id) => void offlineSync.discardItem(id)}
            />
            <motion.button
              type="button"
              whileHover={{ scale: 1.03, y: -1 }}
              whileTap={{ scale: 0.96 }}
              transition={MOTION_SPRING}
              onClick={() => setNewTicketOpen(true)}
              className="btn-primary-elevated inline-flex items-center gap-1.5 rounded-xl px-3 sm:px-4 py-2 min-h-[38px] text-xs font-bold text-white whitespace-nowrap shrink-0"
              style={{
                background: `linear-gradient(180deg, ${accent.gradientFrom}, ${accent.gradientTo})`,
              }}
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Ticket rapide</span>
              <span className="sm:hidden">Ticket</span>
            </motion.button>
          </div>
        </header>

        {/* Compact offline station warning bar */}
        {!offlineSync.isOnline && (
          <button
            type="button"
            onClick={() => setSyncPanelOpen(true)}
            className="flex w-full items-center justify-center gap-2 bg-amber-500 hover:bg-amber-600 transition-colors px-3 py-1.5 text-[0.6875rem] font-bold text-white shadow-sm no-print"
          >
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>
              Hors ligne —{' '}
              {offlineSync.pendingCount > 0
                ? `${offlineSync.pendingCount} transaction${offlineSync.pendingCount > 1 ? 's' : ''} en attente dans IndexedDB · Voir le détail`
                : 'vos données sont enregistrées localement dans IndexedDB.'}
            </span>
          </button>
        )}

        {/* Live 5-day trial countdown bar */}
        {currentUser.plan === 'free_trial' && (
          <TrialCountdownBar
            trialEndsAt={currentUser.trialEndsAt}
            nowMs={nowMs}
            onUpgrade={() => setActiveTab('subscription')}
          />
        )}

        {branding.welcomeBanner?.trim() && activeTab === 'dashboard' && (
          <div
            className="mx-3.5 mt-3.5 sm:mx-6 lg:mx-8 max-w-7xl rounded-2xl border px-4 py-2.5 text-xs font-medium text-slate-800 no-print"
            style={{
              borderColor: accent.border,
              backgroundColor: `${accent.swatch}14`,
            }}
          >
            <span className="font-bold" style={{ color: accent.swatch }}>Annonce :</span>{' '}
            {branding.welcomeBanner}
          </div>
        )}

        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 pb-28 lg:pb-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {activeStation && (
        <UrgentTasksStack
          tasks={stationTasks}
          bays={stationBays}
          tickets={stationTickets}
          nowMs={nowMs}
          onCompleteTask={handleCompleteTask}
          onGoToBays={() => setActiveTab('bays')}
          offsetForPowerUp={powerUpPrefs.visible}
        />
      )}

      <PowerUpDock
        visible={powerUpPrefs.visible}
        expanded={powerUpPrefs.expanded}
        onExpandedChange={(nextExpanded) => updatePowerUpPrefs({ ...powerUpPrefs, expanded: nextExpanded })}
        onHide={() => {
          updatePowerUpPrefs({ visible: false, expanded: false });
          onPowerUpToast?.('PowerUp masqué', 'Réactivez-le à tout moment via l’icône éclair en haut.');
        }}
        currentUser={currentUser}
        plan={plan}
        activeTab={activeTab}
        accentGradientFrom={accent.gradientFrom}
        accentGradientTo={accent.gradientTo}
        isOnline={offlineSync.isOnline}
        pendingSyncCount={offlineSync.pendingCount}
        syncing={offlineSync.syncing}
        onNewTicket={() => setNewTicketOpen(true)}
        onOpenScanner={() => setScannerOpen(true)}
        onSelectTab={(tab) => setActiveTab(tab)}
        onOpenSync={() => setSyncPanelOpen(true)}
      />

      <MobileBottomNav
        activeTab={activeTab}
        showLoyalty={navItems.some((item) => item.id === 'loyalty')}
        onSelectTab={(tab) => setActiveTab(tab)}
        onOpenMenu={() => setMobileMenuOpen(true)}
      />

        {overlays}
        <SeasonalExperience surface="professional" />
    </div>
    </MotionConfig>
  );
}
