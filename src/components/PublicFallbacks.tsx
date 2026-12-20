import { lazy, Suspense } from 'react';
import type { ReactNode } from 'react';
import { MotionConfig } from 'framer-motion';
import type { PowerUpEvent, UserAccount, ERPDatabase } from '../types';
import { isSupabaseConfigured } from '../lib/supabase';
import type { LegalSection } from '../lib/publicRoutes';
import type { useAuthActions } from '../hooks/useAuthActions';
import type { useManagerInviteActions } from '../hooks/useManagerInviteActions';
import type { useOnboardingAction } from '../hooks/useOnboardingAction';
import { AppChunkFallback } from './AppChunkFallback';
import { PowerUpToast } from './PowerUpToast';

const AuthScreen = lazy(() => import('./AuthScreen').then((module) => ({ default: module.AuthScreen })));
const ResetPasswordView = lazy(() => import('./ResetPasswordView').then((module) => ({ default: module.ResetPasswordView })));
const EmailVerificationView = lazy(() => import('./EmailVerificationView').then((module) => ({ default: module.EmailVerificationView })));
const ManagerInviteView = lazy(() => import('./ManagerInviteView').then((module) => ({ default: module.ManagerInviteView })));
const LegalView = lazy(() => import('./LegalView').then((module) => ({ default: module.LegalView })));
const LandingPage = lazy(() => import('./LandingPage').then((module) => ({ default: module.LandingPage })));
const WebmasterGate = lazy(() => import('./WebmasterGate').then((module) => ({ default: module.WebmasterGate })));
const OnboardingWizard = lazy(() => import('./OnboardingWizard').then((module) => ({ default: module.OnboardingWizard })));

interface ToastDeps {
  toast: PowerUpEvent | null;
  setToast: (toast: PowerUpEvent | null) => void;
}

function FallbackFrame({ toast, setToast, children }: ToastDeps & { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <Suspense fallback={<AppChunkFallback />}>
        {children}
      </Suspense>
      <PowerUpToast event={toast} onDismiss={() => setToast(null)} />
    </MotionConfig>
  );
}

type ResetPasswordHandlers = Pick<
  ReturnType<typeof useAuthActions>,
  'handleResetPassword' | 'handleForgotPassword' | 'handleAuthBack'
>;

export function ResetPasswordFallback({
  initialAuthError,
  handleResetPassword,
  handleForgotPassword,
  handleAuthBack,
  toast,
  setToast,
}: ToastDeps & ResetPasswordHandlers & { initialAuthError: string | null }) {
  return (
    <FallbackFrame toast={toast} setToast={setToast}>
      <ResetPasswordView
        supabaseConfigured={isSupabaseConfigured}
        initialError={initialAuthError}
        onReset={handleResetPassword}
        onRequestReset={handleForgotPassword}
        onBack={() => void handleAuthBack()}
      />
    </FallbackFrame>
  );
}

type EmailVerificationHandlers = Pick<
  ReturnType<typeof useAuthActions>,
  'handleEmailVerified' | 'handleResendVerification' | 'handleAuthBack'
>;

export function EmailVerificationFallback({
  initialAuthError,
  handleEmailVerified,
  handleResendVerification,
  handleAuthBack,
  toast,
  setToast,
}: ToastDeps & EmailVerificationHandlers & { initialAuthError: string | null }) {
  return (
    <FallbackFrame toast={toast} setToast={setToast}>
      <EmailVerificationView
        supabaseConfigured={isSupabaseConfigured}
        initialError={initialAuthError}
        onVerified={handleEmailVerified}
        onResend={handleResendVerification}
        onBack={() => void handleAuthBack()}
      />
    </FallbackFrame>
  );
}

type InviteHandlers = Pick<
  ReturnType<typeof useManagerInviteActions>,
  'handleRequestInviteMagicLink' | 'handleAcceptRemoteInvite' | 'handleAcceptLocalInvite'
>;

export function ManagerInviteFallback({
  token,
  db,
  currentUser,
  initialAuthError,
  handleRequestInviteMagicLink,
  handleAcceptRemoteInvite,
  handleAcceptLocalInvite,
  onBack,
  toast,
  setToast,
}: ToastDeps &
  InviteHandlers & {
    token: string;
    db: ERPDatabase;
    currentUser: UserAccount | null;
    initialAuthError: string | null;
    onBack: () => void;
  }) {
  return (
    <FallbackFrame toast={toast} setToast={setToast}>
      <ManagerInviteView
        token={token}
        db={db}
        currentUser={currentUser}
        supabaseConfigured={isSupabaseConfigured}
        initialError={initialAuthError}
        onRequestMagicLink={handleRequestInviteMagicLink}
        onAcceptRemote={handleAcceptRemoteInvite}
        onAcceptLocal={handleAcceptLocalInvite}
        onBack={onBack}
      />
    </FallbackFrame>
  );
}

export function LegalFallback({
  initialSection,
  onBack,
  toast,
  setToast,
}: ToastDeps & { initialSection: LegalSection; onBack: () => void }) {
  return (
    <FallbackFrame toast={toast} setToast={setToast}>
      <LegalView
        initialSection={initialSection}
        onBack={onBack}
      />
    </FallbackFrame>
  );
}

export function LandingFallback({ toast, setToast }: ToastDeps) {
  return (
    <FallbackFrame toast={toast} setToast={setToast}>
      <LandingPage />
    </FallbackFrame>
  );
}

type AuthScreenHandlers = Pick<
  ReturnType<typeof useAuthActions>,
  'handleLogin' | 'handleQuickLogin' | 'handleRegister' | 'handleForgotPassword' | 'handleResendVerification'
>;

export function AuthFallback({
  db,
  initialMode,
  initialAuthError,
  handleLogin,
  handleQuickLogin,
  handleRegister,
  handleForgotPassword,
  handleResendVerification,
  toast,
  setToast,
}: ToastDeps &
  AuthScreenHandlers & {
    db: ERPDatabase;
    initialMode: 'login' | 'register';
    initialAuthError: string | null;
  }) {
  return (
    <FallbackFrame toast={toast} setToast={setToast}>
      <AuthScreen
        users={db.users}
        initialMode={initialMode}
        initialError={initialAuthError}
        onLogin={handleLogin}
        onQuickLogin={handleQuickLogin}
        onRegister={handleRegister}
        onForgotPassword={handleForgotPassword}
        onResendVerification={handleResendVerification}
        allowDemo={import.meta.env.DEV && !isSupabaseConfigured}
      />
    </FallbackFrame>
  );
}

export function WebmasterFallback({
  handleWebmasterLogin,
  onBackToClient,
  toast,
  setToast,
}: ToastDeps & Pick<ReturnType<typeof useAuthActions>, 'handleWebmasterLogin'> & { onBackToClient: () => void }) {
  return (
    <FallbackFrame toast={toast} setToast={setToast}>
      <WebmasterGate
        onLogin={handleWebmasterLogin}
        onBackToClient={onBackToClient}
      />
    </FallbackFrame>
  );
}

export function OnboardingFallback({
  currentUser,
  handleCompleteOnboarding,
  handleLogout,
  toast,
  setToast,
}: ToastDeps &
  Pick<ReturnType<typeof useOnboardingAction>, 'handleCompleteOnboarding'> & {
    currentUser: UserAccount;
    handleLogout: () => void;
  }) {
  return (
    <FallbackFrame toast={toast} setToast={setToast}>
      <OnboardingWizard
        user={currentUser}
        onComplete={handleCompleteOnboarding}
        onLogout={handleLogout}
      />
    </FallbackFrame>
  );
}
