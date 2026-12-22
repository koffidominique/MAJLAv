import { generateId, sanitizeText } from '../utils/format';
import type { Bay, ERPDatabase, Station } from '../types';
import type { AppPermissions } from '../lib/permissions';
import type { AppActions, FireToast } from './appDeps';
import { useAlertDialog } from '../components/ui/AlertDialogProvider';

/** Station bays: creation, maintenance toggle, deletion. */
export interface BayActionsDeps {
  db: ERPDatabase;
  activeStation: Station;
  permissions: AppPermissions;
  stationBays: Bay[];
  updateStation: AppActions['updateStation'];
  setDb: AppActions['setDb'];
  fireToast: FireToast;
}

export function useBayActions(deps: BayActionsDeps) {
  const { confirm } = useAlertDialog();
  const {
    db,
    activeStation,
    permissions,
    stationBays,
    updateStation,
    setDb,
    fireToast,
  } = deps;
const handleAddBay = (name: string, type: Bay['type']) => {
  updateStation((station) => ({
    ...station,
    bays: [
      ...station.bays,
      {
        id: generateId('bay'),
        stationId: activeStation.id,
        number: stationBays.length + 1,
        name: sanitizeText(name, 80),
        type,
        status: 'available',
        assignedWasherIds: [],
        estimatedMinutes: 30,
      },
    ],
  }));
  fireToast('Nouvelle baie ajoutée', `${name} est prête à recevoir des véhicules.`, 'success', 'wash');
};

const handleToggleMaintenance = (bayId: string) => {
  updateStation((station) => ({
    ...station,
    bays: station.bays.map((b) =>
      b.id === bayId
        ? { ...b, status: b.status === 'maintenance' ? 'available' : 'maintenance' }
        : b
    ),
  }));
  fireToast('État baie mis à jour', 'Modification enregistrée.', 'info', 'wash');
};

  const handleDeleteBay = async (bayId: string) => {
    const bay = db.bays.find((item) => item.id === bayId);
    if (!bay || !activeStation || bay.stationId !== activeStation.id || !permissions.canManageBays) return;
    if (!await confirm({
      title: 'Supprimer cette baie ?',
      description: `La baie « ${bay.name} » sera supprimée et les tickets en attente seront remis en file d’attente.`,
      confirmLabel: 'Supprimer la baie',
      variant: 'destructive',
    })) return;
    setDb((previous) => ({
      ...previous,
      bays: previous.bays.filter((item) => item.id !== bayId),
      tickets: previous.tickets.map((ticket) =>
        ticket.bayId === bayId ? { ...ticket, bayId: undefined, status: 'waiting' } : ticket
      ),
      washers: previous.washers.map((washer) =>
        bay.assignedWasherIds.includes(washer.id) ? { ...washer, status: 'disponible' } : washer
      ),
    }));
    fireToast('Baie supprimée', bay.name, 'info', 'wash');
  };

  return {
    handleAddBay,
    handleToggleMaintenance,
    handleDeleteBay,
  };
}
