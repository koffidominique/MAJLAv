import { generateId, sanitizeText } from '../utils/format';
import type { ERPDatabase, InventoryItem, Station } from '../types';
import type { AppPermissions } from '../lib/permissions';
import type { AppActions, FireToast } from './appDeps';
import { useAlertDialog } from '../components/ui/AlertDialogProvider';
import { inventoryItemSchema } from '../lib/validation/schemas';

export interface InventoryItemPatch {
  name?: string | null;
  category?: InventoryItem['category'] | null;
  quantity?: number | null;
  unit?: string | null;
  minThreshold?: number | null;
  unitCost?: number | null;
  supplierName?: string | null;
  supplierPhone?: string | null;
  supplierEmail?: string | null;
  supplierAddress?: string | null;
  reorderQuantity?: number | null;
}

/** Stock inventory: add, quantity update, item update, removal, order marking. */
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

const now = () => new Date().toISOString();

const handleAddStockItem = (input: {
  name: string;
  category: InventoryItem['category'];
  quantity: number;
  unit: string;
  minThreshold?: number;
  unitCost?: number;
  supplierName?: string;
  supplierPhone?: string;
  supplierEmail?: string;
  supplierAddress?: string;
  reorderQuantity?: number;
}) => {
  const validation = inventoryItemSchema.safeParse({
    name: input.name,
    category: input.category,
    quantity: input.quantity,
    unit: input.unit.trim() || 'unités',
    minThreshold: input.minThreshold,
    unitCost: input.unitCost,
    supplierName: input.supplierName,
    supplierPhone: input.supplierPhone,
    supplierEmail: input.supplierEmail,
    supplierAddress: input.supplierAddress,
    reorderQuantity: input.reorderQuantity,
  });
  if (!validation.success) {
    fireToast('Produit invalide', validation.error.issues[0]?.message ?? '', 'warning', 'cash');
    return;
  }
  updateFinance((finance) => ({
    ...finance,
    inventory: [
      ...finance.inventory,
      {
        id: generateId('inv'),
        stationId: activeStation.id,
        name: sanitizeText(input.name, 100),
        category: input.category,
        quantity: input.quantity,
        unit: input.unit.trim() || 'unités',
        minThreshold: input.minThreshold ?? 3,
        unitCost: Number(input.unitCost ?? 0),
        supplierName: sanitizeText(input.supplierName ?? '', 120) || undefined,
        supplierPhone: sanitizeText(input.supplierPhone ?? '', 40) || undefined,
        supplierEmail: sanitizeText(input.supplierEmail ?? '', 120) || undefined,
        supplierAddress: sanitizeText(input.supplierAddress ?? '', 240) || undefined,
        reorderQuantity: input.reorderQuantity ?? undefined,
        updatedAt: now(),
      },
    ],
  }));
  fireToast('Produit ajouté au stock', input.name, 'success', 'cash');
};

const handleUpdateStock = (itemId: string, delta: number) => {
  updateFinance((finance) => ({
    ...finance,
    inventory: finance.inventory.map((i) =>
      i.id === itemId
        ? { ...i, quantity: Math.max(0, i.quantity + delta), updatedAt: now() }
        : i
    ),
  }));
};

const handleUpdateStockItem = (itemId: string, patch: InventoryItemPatch) => {
  const item = db.inventory.find((entry) => entry.id === itemId);
  if (!item || !activeStation || item.stationId !== activeStation.id) return;
  const updated = {
    ...item,
    ...(patch.name !== undefined ? { name: sanitizeText(patch.name ?? '', 100) || item.name } : {}),
    ...(patch.category !== undefined ? { category: patch.category ?? item.category } : {}),
    ...(patch.quantity !== undefined ? { quantity: Math.max(0, Number(patch.quantity)) } : {}),
    ...(patch.unit !== undefined ? { unit: sanitizeText(patch.unit ?? '', 40) || item.unit } : {}),
    ...(patch.minThreshold !== undefined ? { minThreshold: Math.max(0, Number(patch.minThreshold)) } : {}),
    ...(patch.unitCost !== undefined ? { unitCost: Number(patch.unitCost ?? 0) } : {}),
    ...(patch.supplierName !== undefined ? { supplierName: sanitizeText(patch.supplierName ?? '', 120) || undefined } : {}),
    ...(patch.supplierPhone !== undefined ? { supplierPhone: sanitizeText(patch.supplierPhone ?? '', 40) || undefined } : {}),
    ...(patch.supplierEmail !== undefined ? { supplierEmail: sanitizeText(patch.supplierEmail ?? '', 120) || undefined } : {}),
    ...(patch.supplierAddress !== undefined ? { supplierAddress: sanitizeText(patch.supplierAddress ?? '', 240) || undefined } : {}),
    ...(patch.reorderQuantity !== undefined ? { reorderQuantity: patch.reorderQuantity === null ? undefined : Math.max(0, Number(patch.reorderQuantity)) } : {}),
    updatedAt: now(),
  };
  updateFinance((finance) => ({
    ...finance,
    inventory: finance.inventory.map((i) => (i.id === itemId ? updated : i)),
  }));
  fireToast('Produit mis à jour', item.name, 'info', 'cash');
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

const handleMarkStockOrdered = (itemId: string) => {
  const item = db.inventory.find((entry) => entry.id === itemId);
  if (!item || !activeStation || item.stationId !== activeStation.id) return;
  updateFinance((finance) => ({
    ...finance,
    inventory: finance.inventory.map((i) =>
      i.id === itemId ? { ...i, lastOrderedAt: now(), updatedAt: now() } : i
    ),
  }));
  fireToast('Commande enregistrée', `${item.name} — dernière commande notée`, 'info', 'cash');
};

  return {
    handleUpdateStock,
    handleAddStockItem,
    handleUpdateStockItem,
    handleDeleteStockItem,
    handleMarkStockOrdered,
  };
}
