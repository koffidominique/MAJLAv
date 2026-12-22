import { generateId, sanitizeText } from '../utils/format';
import type { ERPDatabase, InventoryItem, Station } from '../types';
import type { AppPermissions } from '../lib/permissions';
import type { AppActions, FireToast } from './appDeps';
import { useAlertDialog } from '../components/ui/AlertDialogProvider';

/** Stock inventory: add, quantity update, removal. */
export interface InventoryActionsDeps {
  db: ERPDatabase;
  activeStation: Station;
  permissions: AppPermissions;
  updateFinance: AppActions['updateFinance'];
  fireToast: FireToast;
}

export function useInventoryActions(deps: InventoryActionsDeps) {
  const { confirm } = useAlertDialog();
  const {
    db,
    activeStation,
    permissions,
    updateFinance,
    fireToast,
  } = deps;
const handleUpdateStock = (itemId: string, delta: number) => {
  updateFinance((finance) => ({
    ...finance,
    inventory: finance.inventory.map((i) =>
      i.id === itemId
        ? { ...i, quantity: Math.max(0, i.quantity + delta), updatedAt: new Date().toISOString() }
        : i
    ),
  }));
};

const handleAddStockItem = (name: string, category: InventoryItem['category'], qty: number, unit: string) => {
  updateFinance((finance) => ({
    ...finance,
    inventory: [
      ...finance.inventory,
      {
        id: generateId('inv'),
        stationId: activeStation.id,
        name: sanitizeText(name, 100),
        category,
        quantity: qty,
        unit,
        minThreshold: 3,
        unitCost: 0,
        updatedAt: new Date().toISOString(),
      },
    ],
  }));
  fireToast('Produit ajouté au stock', name, 'success', 'cash');
};

  const handleDeleteStockItem = async (itemId: string) => {
    const item = db.inventory.find((entry) => entry.id === itemId);
    if (!item || !activeStation || item.stationId !== activeStation.id || !permissions.canManageInventory) return;
    if (!await confirm({
      title: 'Supprimer ce produit du stock ?',
      description: `« ${item.name} » sera retiré du catalogue de stock de cette station.`,
      confirmLabel: 'Supprimer le produit',
      variant: 'destructive',
    })) return;
    updateFinance((finance) => ({
      ...finance,
      inventory: finance.inventory.filter((entry) => entry.id !== itemId),
    }));
    fireToast('Produit supprimé', item.name, 'info', 'cash');
  };

  return {
    handleUpdateStock,
    handleAddStockItem,
    handleDeleteStockItem,
  };
}
