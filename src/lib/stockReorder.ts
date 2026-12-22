import type { InventoryItem } from '../types';

export function isStockAtOrBelowThreshold(item: InventoryItem): boolean {
  return item.quantity <= item.minThreshold;
}

/**
 * Preferred quantity to order. An explicit `reorderQuantity` wins; otherwise
 * the target is twice the threshold so the station is not immediately below
 * the line again after the next delivery.
 */
export function getSuggestedOrderQuantity(item: InventoryItem): number {
  if (item.quantity > item.minThreshold) return 0;
  if (item.reorderQuantity && item.reorderQuantity > 0) return item.reorderQuantity;
  const target = Math.max(item.minThreshold * 2, item.minThreshold + 1);
  return Math.max(0, Math.ceil(target - item.quantity));
}

export interface StockOrderSuggestion {
  item: InventoryItem;
  quantity: number;
  unit: string;
  estimatedCost: number;
  supplierName: string;
  supplierContact: string;
}

export function getStockOrderSuggestion(item: InventoryItem): StockOrderSuggestion | null {
  const quantity = getSuggestedOrderQuantity(item);
  if (quantity <= 0) return null;
  const supplierName = item.supplierName?.trim() || 'Fournisseur non renseigné';
  const supplierContact = [item.supplierPhone?.trim(), item.supplierEmail?.trim()]
    .filter(Boolean)
    .join(' · ');
  return {
    item,
    quantity,
    unit: item.unit,
    estimatedCost: quantity * item.unitCost,
    supplierName,
    supplierContact,
  };
}

export function formatStockOrderSuggestion(suggestion: StockOrderSuggestion): string {
  return `${suggestion.item.name} · ${suggestion.quantity} ${suggestion.unit} · ${suggestion.estimatedCost.toLocaleString('fr-CI')} FCFA`;
}