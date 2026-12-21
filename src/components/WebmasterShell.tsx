import { lazy } from 'react';
import { WebmasterLayout, type WebmasterLayoutProps } from './WebmasterLayout';
import { type SuperAdminWorkspaceProps } from './SuperAdminWorkspace';

const SuperAdminWorkspace = lazy(() => import('./SuperAdminWorkspace').then((module) => ({ default: module.SuperAdminWorkspace })));

/**
 * Shell webmaster : WebmasterLayout > SuperAdminWorkspace (lazy).
 * Extrait textuellement de App.tsx (renderWebmasterShell) — aucun
 * comportement modifié ; App conserve le calcul initialTab/onTabChange.
 */
export type WebmasterShellProps = Omit<WebmasterLayoutProps, 'children'> & SuperAdminWorkspaceProps;

export function WebmasterShell(props: WebmasterShellProps) {
  const {
    theme, currentUser, handleLogout, toast, setToast,
    initialTab, onTabChange, users, stations, tickets, requests, supportTickets, paymentIntents,
    managerInvites, nowMs, auditEntries, cashOnly, onRejectRequest, onIssueReference,
    onTransmitReference, onRevokeReference, onUpdatePassword, messages, cashReferences,
    onUpdateUserStatus, onExtendTrial, onReplySupport, onUpdateSupportStatus,
  } = props;

    return (
      <WebmasterLayout
        theme={theme}
        currentUser={currentUser}
        handleLogout={handleLogout}
        toast={toast}
        setToast={setToast}
      >
              <SuperAdminWorkspace
                initialTab={initialTab}
                onTabChange={onTabChange}
                users={users}
                stations={stations}
                tickets={tickets}
                requests={requests}
                supportTickets={supportTickets}
                paymentIntents={paymentIntents}
                managerInvites={managerInvites}
                nowMs={nowMs}
                auditEntries={auditEntries}
                currentUser={currentUser}
                cashOnly={cashOnly}
                onRejectRequest={onRejectRequest}
                onIssueReference={onIssueReference}
                onTransmitReference={onTransmitReference}
                onRevokeReference={onRevokeReference}
                onUpdatePassword={onUpdatePassword}
                messages={messages}
                cashReferences={cashReferences}
                onUpdateUserStatus={onUpdateUserStatus}
                onExtendTrial={onExtendTrial}
                onReplySupport={onReplySupport}
                onUpdateSupportStatus={onUpdateSupportStatus}
              />
      </WebmasterLayout>
    );

}
