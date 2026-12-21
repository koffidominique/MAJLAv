import { generateId, sanitizeText } from '../utils/format';
import { isUuid } from '../store/entityMapper';
import { isSupabaseConfigured } from '../lib/supabase';
import { updateTeamMemberPermissionsSupabase } from '../store/supabaseRepository';
import { normalizePermissions } from '../lib/permissions';
import type {
  ERPDatabase,
  ManagerPermissions,
  PayrollEntry,
  Station,
  UserAccount,
} from '../types';
import type { AppPermissions } from '../lib/permissions';
import type { AppActions, FireToast } from './appDeps';

/** Team domain: payroll preparation, washer roster, manager contact. */
export interface TeamActionsDeps {
  db: ERPDatabase;
  currentUser: UserAccount;
  activeStation: Station;
  permissions: AppPermissions;
  updateFinance: AppActions['updateFinance'];
  updateAuth: AppActions['updateAuth'];
  updateStation: AppActions['updateStation'];
  fireToast: FireToast;
}

export function useTeamActions(deps: TeamActionsDeps) {
  const {
    db,
    currentUser,
    activeStation,
    permissions,
    updateFinance,
    updateAuth,
    updateStation,
    fireToast,
  } = deps;
  const handleCreatePayroll = (
    washer: (typeof db.washers)[number],
    calculation: { grossCommission: number; advanceAmount: number; netPay: number },
    periodStart: string,
    periodEnd: string
  ) => {
    if (!activeStation || !permissions.canManageTeam || washer.stationId !== activeStation.id) return;
    if (!periodStart || !periodEnd || periodStart.slice(0, 10) > periodEnd.slice(0, 10)) {
      fireToast('Période de paie invalide', 'La date de fin doit suivre la date de début.', 'warning', 'cash');
      return;
    }
    if (![calculation.grossCommission, calculation.advanceAmount, calculation.netPay].every((value) => Number.isFinite(value) && value >= 0)) return;
    const duplicate = db.payrollEntries.some(
      (entry) =>
        entry.stationId === activeStation.id &&
        entry.washerId === washer.id &&
        entry.periodStart.slice(0, 10) === periodStart.slice(0, 10) &&
        entry.periodEnd.slice(0, 10) === periodEnd.slice(0, 10)
    );
    if (duplicate) {
      fireToast('Versement déjà préparé', 'Modifiez la période ou validez le versement existant.', 'warning', 'cash');
      return;
    }
    const now = new Date().toISOString();
    const entry: PayrollEntry = {
      id: generateId('pay'),
      stationId: activeStation.id,
      washerId: washer.id,
      periodStart,
      periodEnd,
      ...calculation,
      status: 'pending',
      receiptNumber: `PAY-${Date.now()}-${washer.id.slice(-4).toUpperCase()}`,
      createdAt: now,
    };
    updateFinance((finance) => ({ ...finance, payrollEntries: [entry, ...finance.payrollEntries] }));
    fireToast('Versement préparé', `${washer.fullName} · net ${calculation.netPay.toLocaleString('fr-FR')} FCFA`, 'success', 'cash');
  };

  const handleMarkPayrollPaid = (entry: PayrollEntry, paymentMethod: PayrollEntry['paymentMethod']) => {
    if (!permissions.canManageTeam || paymentMethod !== 'cash' || !activeStation || entry.stationId !== activeStation.id) return;
    const paidAt = new Date().toISOString();
    updateFinance((finance) => ({
      ...finance,
      payrollEntries: finance.payrollEntries.map((item) =>
        item.id === entry.id
          ? { ...item, status: 'paid', paidAt, paymentMethod, updatedAt: paidAt }
          : item
      ),
    }));
    fireToast('Versement marqué payé', `Reçu ${entry.receiptNumber ?? entry.id} disponible par WhatsApp.`, 'success', 'cash');
  };

const handleAddWasher = (data: {
    fullName: string;
    phone: string;
    specialty: string;
    commissionPercent: number;
  }) => {
  if (!permissions.canManageTeam) return;
  updateStation((station) => ({
    ...station,
    washers: [
      ...station.washers,
      {
        id: generateId('wsh'),
        stationId: activeStation.id,
        fullName: sanitizeText(data.fullName, 100),
        phone: sanitizeText(data.phone, 30),
        specialty: data.specialty,
        status: 'disponible',
        commissionPercent: data.commissionPercent,
        washesToday: 0,
        earnedToday: 0,
        hiredAt: new Date().toISOString(),
      },
    ],
  }));
  fireToast('Laveur ajouté', `${data.fullName} est prêt à être assigné aux baies.`, 'success');
};

const handleRemoveWasher = (washerId: string) => {
  if (!permissions.canManageTeam) return;
  updateStation((station) => ({
    ...station,
    washers: station.washers.filter((w) => w.id !== washerId),
  }));
  fireToast('Laveur retiré', 'Votre équipe a été mise à jour.', 'info');
};

const handleToggleWasherStatus = (washerId: string) => {
  if (!permissions.canManageTeam) return;
  updateStation((station) => ({
    ...station,
    washers: station.washers.map((w) =>
      w.id === washerId
        ? {
            ...w,
            status:
              w.status === 'disponible'
                ? 'repos'
                : w.status === 'repos'
                  ? 'disponible'
                  : 'disponible',
          }
        : w
    ),
  }));
};

const handleUpdateEmployeePermissions = async (employeeId: string, nextPermissions: ManagerPermissions) => {
  if ((currentUser.role !== 'owner' && currentUser.role !== 'super_admin') || !activeStation) {
    throw new Error('Seul le propriétaire peut modifier les permissions de l’équipe.');
  }
  const employee = db.users.find((user) => user.id === employeeId);
  if (!employee || employee.id === currentUser.id || !['manager', 'cashier'].includes(employee.role) || employee.ownerId !== activeStation.ownerId) {
    throw new Error('Employé introuvable pour cette station.');
  }
  const normalized = normalizePermissions(nextPermissions, employee.role);
  if (isSupabaseConfigured) {
    if (!isUuid(employee.id)) throw new Error('Le profil Supabase de cet employé est introuvable.');
    const result = await updateTeamMemberPermissionsSupabase({ stationId: activeStation.id, memberId: employee.id, permissions: normalized });
    if ('error' in result) throw new Error(result.error);
  }
  updateAuth((auth) => ({
    ...auth,
    users: auth.users.map((user) => user.id === employee.id ? { ...user, permissions: normalized } : user),
  }));
  fireToast('Permissions mises à jour', `${employee.fullName || employee.email} · droits enregistrés.`, 'success', 'settings');
};

const handleUpdateManager = (managerName: string, managerPhone: string) => {
  if (currentUser.role !== 'owner' && currentUser.role !== 'super_admin') return;
  updateStation((station) => ({
    ...station,
    stations: station.stations.map((s) =>
      s.id === activeStation.id
        ? {
            ...s,
            managerName: sanitizeText(managerName, 100),
            managerPhone: sanitizeText(managerPhone, 30),
          }
        : s
    ),
  }));
  fireToast('Gérant mis à jour', managerName, 'success', 'settings');
};

  return {
    handleCreatePayroll,
    handleMarkPayrollPaid,
    handleAddWasher,
    handleRemoveWasher,
    handleToggleWasherStatus,
    handleUpdateManager,
    handleUpdateEmployeePermissions,
  };
}
