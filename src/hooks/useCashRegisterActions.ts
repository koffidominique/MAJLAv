import {
  closeCashSessionRpc,
  openCashSessionRpc,
} from '../lib/financialRpc';
import { calculateCashReport } from '../utils/p1';
import { expenseSchema, fcfAmountSchema } from '../lib/validation/schemas';
import { generateId, sanitizeText } from '../utils/format';
import { CASH_ONLY_PAYMENTS, PAYMENT_METHODS } from '../constants';
import type {
  CashSession,
  ERPDatabase,
  Expense,
  PaymentMethod,
  Station,
  UserAccount,
} from '../types';
import type { AppPermissions } from '../lib/permissions';
import type {
  CashExpenseInput,
  RegisterResult,
} from '../components/CashRegisterView';
import type { AppActions, FinanceLockRef, FireToast } from './appDeps';

/** Daily cash register: opening, Z-closing, expenses. */
export interface CashRegisterActionsDeps {
  db: ERPDatabase;
  activeStation: Station | null;
  currentUser: UserAccount | null;
  permissions: AppPermissions;
  inFlightFinanceRef: FinanceLockRef;
  updateFinance: AppActions['updateFinance'];
  fireToast: FireToast;
}

export function useCashRegisterActions(deps: CashRegisterActionsDeps) {
  const {
    db,
    activeStation,
    currentUser,
    permissions,
    inFlightFinanceRef,
    updateFinance,
    fireToast,
  } = deps;
  const handleOpenCash = (
    openingFloat: number,
    stationId = activeStation?.id,
    notes?: string
  ): RegisterResult => {
    const station = db.stations.find((item) => item.id === stationId);
    if (!station) return { ok: false, error: 'Station introuvable.' };
    if (!permissions.canViewProfit && !permissions.canCloseCash) {
      fireToast('Ouverture non autorisée', 'Votre rôle ne peut pas ouvrir une caisse.', 'warning', 'cash');
      return { ok: false, error: 'Votre rôle ne peut pas ouvrir une caisse.' };
    }
    if (db.cashSessions.some((session) => session.stationId === station.id && session.status === 'open')) {
      fireToast('Caisse déjà ouverte', 'Clôturez la session en cours avant d’en ouvrir une autre.', 'warning', 'cash');
      return { ok: false, error: 'Une caisse est déjà ouverte pour cette station.' };
    }
    const amountValidation = fcfAmountSchema.safeParse(openingFloat);
    if (!amountValidation.success) {
      return { ok: false, error: amountValidation.error.issues[0]?.message ?? 'Fond de caisse invalide.' };
    }
    const lockKey = `cash_open:${station.id}`;
    if (inFlightFinanceRef.current.has(lockKey)) {
      return { ok: false, error: 'Ouverture de caisse déjà en cours.' };
    }
    inFlightFinanceRef.current.add(lockKey);
    const now = new Date().toISOString();
    const session: CashSession = {
      id: generateId('cash'),
      stationId: station.id,
      openedAt: now,
      openingFloat: amountValidation.data,
      actualByMethod: Object.fromEntries(PAYMENT_METHODS.map((method) => [method.id, 0])),
      status: 'open',
      notes: notes?.trim() || undefined,
      createdAt: now,
    };
    updateFinance((finance) => ({ ...finance, cashSessions: [session, ...finance.cashSessions] }));
    void openCashSessionRpc({
      stationId: station.id,
      openingFloat: session.openingFloat,
      notes: session.notes,
      idempotencyKey: `cash_open:${session.id}`,
    })
      .then((result) => {
        if (!result.ok && !result.rpcUnavailable) {
          updateFinance((finance) => ({
            ...finance,
            cashSessions: finance.cashSessions.filter((item) => item.id !== session.id),
          }));
          fireToast('Ouverture refusée par le serveur', result.error ?? 'Vérifiez vos droits et la caisse en cours.', 'warning', 'cash');
        }
      })
      .finally(() => {
        inFlightFinanceRef.current.delete(lockKey);
      });
    fireToast('Caisse ouverte', `Fond de caisse : ${session.openingFloat.toLocaleString('fr-FR')} FCFA.`, 'success', 'cash');
    return { ok: true };
  };

  const handleCloseCash = (
    sessionId: string,
    actualByMethod: Partial<Record<PaymentMethod, number>>,
    notes?: string,
    stationId = activeStation?.id
  ): RegisterResult => {
    const station = db.stations.find((item) => item.id === stationId);
    if (!station || !currentUser || !permissions.canCloseCash) {
      fireToast('Clôture non autorisée', 'Votre rôle ne peut pas valider une clôture Z.', 'warning', 'cash');
      return { ok: false, error: 'Votre rôle ne peut pas valider une clôture Z.' };
    }
    const session = db.cashSessions.find((item) => item.id === sessionId && item.stationId === station.id);
    if (!session || session.status === 'closed') return { ok: false, error: 'Session de caisse introuvable ou déjà clôturée.' };
    const lockKey = `cash_close:${sessionId}`;
    if (inFlightFinanceRef.current.has(lockKey)) {
      return { ok: false, error: 'Clôture déjà en cours.' };
    }
    inFlightFinanceRef.current.add(lockKey);
    const previousSession = { ...session };
    const closedAt = new Date().toISOString();
    const report = calculateCashReport(
      { ...session, closedAt, actualByMethod },
      db.tickets.filter((ticket) => ticket.stationId === station.id),
      db.expenses.filter((expense) => expense.stationId === station.id),
      db.payrollEntries.filter((entry) => entry.stationId === station.id)
    );
    updateFinance((finance) => ({
      ...finance,
      cashSessions: finance.cashSessions.map((item) =>
        item.id === sessionId
          ? {
              ...item,
              status: 'closed',
              closedAt,
              closureDate: closedAt.slice(0, 10),
              actualByMethod,
              theoreticalByMethod: report.theoreticalByMethod,
              expectedByMethod: report.expectedByMethod,
              theoreticalTotal: report.theoreticalTotal,
              expectedTotal: report.expectedTotal,
              countedTotal: report.actualTotal,
              difference: report.differenceTotal,
              locked: true,
              lockedBy: currentUser.id,
              lockedAt: closedAt,
              notes,
              closedBy: currentUser.fullName,
              updatedAt: closedAt,
            }
          : item
      ),
    }));
    void closeCashSessionRpc({
      sessionId,
      actualByMethod,
      notes,
    })
      .then((result) => {
        if (!result.ok && !result.rpcUnavailable) {
          updateFinance((finance) => ({
            ...finance,
            cashSessions: finance.cashSessions.map((item) =>
              item.id === sessionId ? previousSession : item
            ),
          }));
          fireToast('Clôture Z refusée par le serveur', result.error ?? 'La session reste ouverte.', 'warning', 'cash');
        }
      })
      .finally(() => {
        inFlightFinanceRef.current.delete(lockKey);
      });
    fireToast(
      'Clôture Z validée',
      `Écart théorique/réel : ${report.differenceTotal > 0 ? '+' : ''}${report.differenceTotal.toLocaleString('fr-FR')} FCFA.`,
      report.differenceTotal === 0 ? 'success' : 'warning', 'cash'
    );
    return { ok: true };
  };

  const handleAddExpense = (
    input: CashExpenseInput,
    stationId = activeStation?.id
  ): RegisterResult => {
    const station = db.stations.find((item) => item.id === stationId);
    if (!station) return { ok: false, error: 'Station introuvable.' };
    if (!permissions.canViewProfit && !permissions.canCloseCash) {
      fireToast('Action non autorisée', 'Votre rôle ne peut pas enregistrer de dépense.', 'warning', 'cash');
      return { ok: false, error: 'Votre rôle ne peut pas enregistrer de dépense.' };
    }
    if (input.category === 'washer_advance' && !input.washerId) {
      fireToast('Avance incomplète', 'Sélectionnez le laveur concerné.', 'warning', 'cash');
      return { ok: false, error: 'Sélectionnez le laveur concerné par l’avance.' };
    }
    const validation = expenseSchema.safeParse(input);
    if (!validation.success) {
      return { ok: false, error: validation.error.issues[0]?.message ?? 'Dépense invalide.' };
    }
    const values = validation.data;
    const now = new Date().toISOString();
    const expense: Expense = {
      ...values,
      // Cash-only mode remains a hard operating constraint. If it is later
      // disabled deliberately, the existing payment-method model is used.
      paymentMethod: CASH_ONLY_PAYMENTS ? 'cash' : values.paymentMethod,
      id: generateId('exp'),
      stationId: station.id,
      authorId: currentUser?.id,
      label: sanitizeText(values.label, 120),
      amount: values.amount,
      createdAt: now,
    };
    updateFinance((finance) => ({ ...finance, expenses: [expense, ...finance.expenses] }));
    fireToast('Dépense enregistrée', `${expense.label} · ${expense.amount.toLocaleString('fr-FR')} FCFA`, 'success', 'cash');
    return { ok: true };
  };

  const handleDeleteExpense = (expenseId: string) => {
    if (!permissions.canViewProfit || !activeStation) return;
    const expense = db.expenses.find((item) => item.id === expenseId);
    if (!expense || expense.stationId !== activeStation.id) return;
    updateFinance((finance) => ({
      ...finance,
      expenses: finance.expenses.filter((item) => item.id !== expenseId),
    }));
    fireToast('Dépense supprimée', 'Le rapport a été recalculé.', 'info', 'cash');
  };

  return {
    handleOpenCash,
    handleCloseCash,
    handleAddExpense,
    handleDeleteExpense,
  };
}
