import { containsCashReferenceCode } from '../lib/cashSubscriptionUtils';
import { generateId, sanitizeText } from '../utils/format';
import type {
  ERPDatabase,
  Station,
  SupportPriority,
  SupportStatus,
  UserAccount,
} from '../types';
import type { AppActions, FireToast } from './appDeps';
import { useAlertDialog } from '../components/ui/AlertDialogProvider';

/**
 * Support conversations: owner create/reply/delete plus the webmaster
 * reply and status updates of the same inbox.
 */
export interface SupportActionsDeps {
  db: ERPDatabase;
  activeStation: Station | null;
  currentUser: UserAccount;
  updateSaas: AppActions['updateSaas'];
  fireToast: FireToast;
}

export function useSupportActions(deps: SupportActionsDeps) {
  const { confirm } = useAlertDialog();
  const { db, activeStation, currentUser, updateSaas, fireToast } = deps;
  const handleDeleteSupportTicket = async (ticketId: string) => {
    const ticket = db.supportTickets.find((item) => item.id === ticketId);
    if (!ticket) return;
    if (ticket.subscriptionRequestId) {
      fireToast('Conversation protégée', 'Le chat cash Owner ↔ Super admin ne peut pas être supprimé.', 'warning');
      return;
    }
    if (!await confirm({
      title: 'Supprimer cette conversation ?',
      description: `La conversation « ${ticket.subject} » et ses messages seront supprimés.`,
      confirmLabel: 'Supprimer la conversation',
      variant: 'destructive',
    })) return;
    updateSaas((saas) => ({
      ...saas,
      supportTickets: saas.supportTickets.filter((item) => item.id !== ticketId),
    }));
    fireToast('Conversation supprimée', ticket.subject, 'info');
  };

  const handleDeleteSupportMessage = async (ticketId: string, messageId: string) => {
    const ticket = db.supportTickets.find((item) => item.id === ticketId);
    if (ticket?.subscriptionRequestId) {
      fireToast('Message protégé', 'Les messages du chat cash ne peuvent pas être supprimés.', 'warning');
      return;
    }
    if (!await confirm({
      title: 'Supprimer ce message ?',
      description: 'Le message sera retiré de cette conversation.',
      confirmLabel: 'Supprimer le message',
      variant: 'destructive',
    })) return;
    updateSaas((saas) => ({
      ...saas,
      supportTickets: saas.supportTickets.map((ticket) =>
        ticket.id === ticketId
          ? {
              ...ticket,
              updatedAt: new Date().toISOString(),
              messages: ticket.messages.filter((message) => message.id !== messageId),
            }
          : ticket
      ),
    }));
    fireToast('Message supprimé', 'La conversation a été mise à jour.', 'info');
  };

const handleCreateSupportTicket = (subject: string, priority: SupportPriority, body: string) => {
  if (containsCashReferenceCode(subject) || containsCashReferenceCode(body)) {
    fireToast('Message refusé', 'Un code de validation ne peut pas être envoyé dans le chat.', 'warning');
    return;
  }
  const nowIso = new Date().toISOString();
  const ticketId = generateId('sup');
  const messageId = generateId('msg');
  updateSaas((saas) => ({
    ...saas,
    supportTickets: [
      {
        id: ticketId,
        localId: ticketId,
        userId: currentUser.id,
        ownerName: currentUser.fullName,
        stationName: activeStation?.name ?? 'Station',
        subject: sanitizeText(subject, 120),
        priority,
        status: 'open',
        createdAt: nowIso,
        updatedAt: nowIso,
        messages: [
          {
            id: messageId,
            localId: messageId,
            ticketId,
            senderId: currentUser.id,
            senderRole: 'owner',
            senderName: currentUser.fullName,
            body: sanitizeText(body, 1000),
            createdAt: nowIso,
            updatedAt: nowIso,
          },
        ],
      },
      ...saas.supportTickets,
    ],
  }));
  fireToast('Chat support ouvert', 'Votre message a été envoyé au super admin.', 'success');
};

const handleReplySupportTicket = (ticketId: string, body: string) => {
  if (containsCashReferenceCode(body)) {
    fireToast('Message refusé', 'Un code de validation ne peut pas être envoyé dans le chat.', 'warning');
    return;
  }
  const nowIso = new Date().toISOString();
  const messageId = generateId('msg');
  updateSaas((saas) => ({
    ...saas,
    supportTickets: saas.supportTickets.map((t) =>
      t.id === ticketId
        ? {
            ...t,
            // The cash thread is append-only for its owner. Do
            // not emit a forbidden ticket metadata update.
            updatedAt: t.subscriptionRequestId ? t.updatedAt : nowIso,
            messages: [
              ...t.messages,
              {
                id: messageId,
                localId: messageId,
                ticketId,
                senderId: currentUser.id,
                senderRole: 'owner',
                senderName: currentUser.fullName,
                body: sanitizeText(body, 1000),
                createdAt: nowIso,
                updatedAt: nowIso,
              },
            ],
          }
        : t
    ),
  }));
};

const handleWebmasterReplySupport = (ticketId: string, body: string) => {
if (containsCashReferenceCode(body)) {
  fireToast('Message refusé', 'Un code de validation ne peut pas être envoyé dans le chat.', 'warning');
  return;
}
const nowIso = new Date().toISOString();
const messageId = generateId('msg');
updateSaas((saas) => ({
  ...saas,
  supportTickets: saas.supportTickets.map((t) =>
    t.id === ticketId
      ? {
          ...t,
          status: t.status === 'open' ? 'in_progress' : t.status,
          updatedAt: nowIso,
          messages: [
            ...t.messages,
            {
              id: messageId,
              localId: messageId,
              ticketId,
              senderId: currentUser.id,
              senderRole: 'super_admin',
              senderName: currentUser.fullName,
              body: sanitizeText(body, 1000),
              createdAt: nowIso,
              updatedAt: nowIso,
            },
          ],
        }
      : t
  ),
}));
fireToast('Réponse envoyée', 'Le propriétaire de la station la verra immédiatement.', 'success');
};

const handleWebmasterUpdateSupportStatus = (ticketId: string, status: SupportStatus) => {
updateSaas((saas) => ({
  ...saas,
  supportTickets: saas.supportTickets.map((t) =>
    t.id === ticketId ? { ...t, status, updatedAt: new Date().toISOString() } : t
  ),
}));
fireToast('Statut support mis à jour', status === 'resolved' ? 'Ticket marqué résolu.' : 'Ticket mis à jour.', 'info');
};

  return {
    handleDeleteSupportTicket,
    handleDeleteSupportMessage,
    handleCreateSupportTicket,
    handleReplySupportTicket,
    handleWebmasterReplySupport,
    handleWebmasterUpdateSupportStatus,
  };
}
