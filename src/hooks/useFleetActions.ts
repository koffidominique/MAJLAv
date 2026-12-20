import { createAuditEntry, createFleetInvoice } from '../lib/p2';
import { fleetAccountSchema } from '../lib/validation/schemas';
import { generateId, sanitizeText } from '../utils/format';
import type { ERPDatabase, FleetAccount, FleetInvoice, Station, UserAccount } from '../types';
import type { AppPermissions } from '../lib/permissions';
import type { FleetAccountForm } from '../components/FleetBillingView';
import type { AppActions, FireToast } from './appDeps';

/** Fleet billing: account CRUD, monthly statement issue, cash payment. */
export interface FleetActionsDeps {
  db: ERPDatabase;
  activeStation: Station | null;
  currentUser: UserAccount | null;
  permissions: AppPermissions;
  updateLoyalty: AppActions['updateLoyalty'];
  setDb: AppActions['setDb'];
  fireToast: FireToast;
}

export function useFleetActions(deps: FleetActionsDeps) {
  const {
    db,
    activeStation,
    currentUser,
    permissions,
    updateLoyalty,
    setDb,
    fireToast,
  } = deps;
  const handleSaveFleetAccount = (input: FleetAccountForm) => {
    if (!activeStation || !currentUser || !permissions.canManageFleet) return;
    const validation = fleetAccountSchema.safeParse(input);
    if (!validation.success) {
      fireToast('Compte flotte invalide', validation.error.issues[0]?.message ?? 'Vérifiez les informations saisies.', 'warning');
      return;
    }
    const values = validation.data;
    const plates = [...new Set(values.plates.split(',').map((plate) => plate.trim().toUpperCase()).filter(Boolean))];
    if (values.id) {
      updateLoyalty((loyalty) => ({
        ...loyalty,
        fleetAccounts: loyalty.fleetAccounts.map((account) =>
          account.id === values.id && account.stationId === activeStation.id
            ? {
                ...account,
                name: sanitizeText(values.name, 120),
                contactName: sanitizeText(values.contactName, 100),
                phone: sanitizeText(values.phone, 30),
                email: values.email?.trim(),
                plateNumbers: plates,
                monthlyAmount: values.monthlyAmount,
                billingDay: values.billingDay,
                updatedAt: new Date().toISOString(),
              }
            : account
        ),
      }));
    } else {
      const account: FleetAccount = {
        id: generateId('fleet'),
        stationId: activeStation.id,
        ownerId: activeStation.ownerId,
        name: sanitizeText(values.name, 120),
        contactName: sanitizeText(values.contactName, 100),
        phone: sanitizeText(values.phone, 30),
        email: values.email?.trim(),
        plateNumbers: plates,
        monthlyAmount: values.monthlyAmount,
        billingDay: values.billingDay,
        status: 'active',
        createdAt: new Date().toISOString(),
      };
      updateLoyalty((loyalty) => ({ ...loyalty, fleetAccounts: [account, ...loyalty.fleetAccounts] }));
    }
  };

  const handleIssueFleetInvoice = (accountId: string, period: string) => {
    if (!permissions.canManageFleet) return;
    if (!activeStation || !currentUser) return;
    const account = db.fleetAccounts.find((item) => item.id === accountId && item.stationId === activeStation.id);
    if (!account) return;
    const boundsPeriod = `${period.slice(0, 7)}-01`;
    if (db.fleetInvoices.some((invoice) => invoice.fleetAccountId === accountId && invoice.periodStart === boundsPeriod && invoice.status !== 'draft')) {
      fireToast('Relevé déjà émis', 'Choisissez une autre période.', 'warning', 'cash');
      return;
    }
    const invoice: FleetInvoice = createFleetInvoice(account, db.tickets, db.fleetInvoices, boundsPeriod);
    const entry = createAuditEntry({
      stationId: activeStation.id,
      actorId: currentUser.id,
      actorName: currentUser.fullName,
      action: 'fleet_invoice_issued',
      label: `Relevé ${invoice.invoiceNumber}`,
      newValue: invoice.invoiceNumber,
      amount: invoice.amount,
    });
    setDb((previous) => ({ ...previous, fleetInvoices: [invoice, ...previous.fleetInvoices], auditEntries: [entry, ...previous.auditEntries] }));
    fireToast('Relevé mensuel émis', `${invoice.invoiceNumber} · ${invoice.amount.toLocaleString('fr-FR')} FCFA`, 'success', 'cash');
  };

  const handlePayFleetInvoice = (invoiceId: string) => {
    const invoice = db.fleetInvoices.find((item) => item.id === invoiceId);
    if (!invoice || !currentUser || !activeStation || invoice.stationId !== activeStation.id || invoice.status === 'paid' || !permissions.canManageFleet) return;
    const now = new Date().toISOString();
    const paid: FleetInvoice = { ...invoice, status: 'paid', paidAt: now, paymentMethod: 'cash', receiptNumber: `ESP-${Date.now()}`, updatedAt: now };
    const entry = createAuditEntry({
      stationId: activeStation.id,
      actorId: currentUser.id,
      actorName: currentUser.fullName,
      action: 'fleet_invoice_paid',
      label: `Paiement ${invoice.invoiceNumber}`,
      oldValue: invoice.status,
      newValue: 'paid',
      amount: invoice.amount,
      reason: 'Encaissement manuel en espèces',
    });
    setDb((previous) => ({
      ...previous,
      fleetInvoices: previous.fleetInvoices.map((item) => item.id === invoiceId ? paid : item),
      auditEntries: [entry, ...previous.auditEntries],
    }));
    fireToast('Facture flotte encaissée', `${invoice.invoiceNumber} · espèces`, 'success', 'cash');
  };

  return {
    handleSaveFleetAccount,
    handleIssueFleetInvoice,
    handlePayFleetInvoice,
  };
}
