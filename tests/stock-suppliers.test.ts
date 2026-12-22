import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getSuggestedOrderQuantity,
  getStockOrderSuggestion,
  isStockAtOrBelowThreshold,
  formatStockOrderSuggestion,
} from '../src/lib/stockReorder.ts';
import type { InventoryItem } from '../src/types.ts';

const baseItem = (overrides: Partial<InventoryItem> = {}): InventoryItem => ({
  id: 'inv_1',
  stationId: 'st_alpha',
  name: 'Shampoing',
  category: 'shampoing',
  quantity: 10,
  unit: 'bidons',
  minThreshold: 5,
  unitCost: 1500,
  updatedAt: new Date('2026-12-22T12:00:00.000Z').toISOString(),
  ...overrides,
});

test('stockReorder: isStockAtOrBelowThreshold when quantity equals threshold', () => {
  assert.equal(isStockAtOrBelowThreshold(baseItem({ quantity: 5, minThreshold: 5 })), true);
});

test('stockReorder: isStockAtOrBelowThreshold when quantity above threshold', () => {
  assert.equal(isStockAtOrBelowThreshold(baseItem({ quantity: 6, minThreshold: 5 })), false);
});

test('stockReorder: isStockAtOrBelowThreshold when quantity zero', () => {
  assert.equal(isStockAtOrBelowThreshold(baseItem({ quantity: 0, minThreshold: 5 })), true);
});

test('stockReorder: getSuggestedOrderQuantity returns zero when above threshold', () => {
  assert.equal(getSuggestedOrderQuantity(baseItem({ quantity: 10, minThreshold: 5 })), 0);
});

test('stockReorder: getSuggestedOrderQuantity uses explicit reorderQuantity', () => {
  assert.equal(getSuggestedOrderQuantity(baseItem({ quantity: 2, minThreshold: 5, reorderQuantity: 12 })), 12);
});

test('stockReorder: getSuggestedOrderQuantity computes gap to double threshold', () => {
  // quantity 2, threshold 5 -> target max(10, 6) = 10 -> gap 8
  assert.equal(getSuggestedOrderQuantity(baseItem({ quantity: 2, minThreshold: 5 })), 8);
});

test('stockReorder: getSuggestedOrderQuantity respects reorderQuantity even when larger than gap', () => {
  assert.equal(getSuggestedOrderQuantity(baseItem({ quantity: 4, minThreshold: 5, reorderQuantity: 20 })), 20);
});

test('stockReorder: getStockOrderSuggestion returns null when above threshold', () => {
  assert.equal(getStockOrderSuggestion(baseItem({ quantity: 10, minThreshold: 5 })), null);
});

test('stockReorder: getStockOrderSuggestion builds supplier and contact', () => {
  const item = baseItem({
    quantity: 1,
    minThreshold: 5,
    supplierName: 'Savon Pro',
    supplierPhone: '+225 07 00 00 00',
    supplierEmail: 'contact@savonpro.ci',
    unitCost: 2000,
  });
  const suggestion = getStockOrderSuggestion(item);
  assert.ok(suggestion);
  assert.equal(suggestion!.supplierName, 'Savon Pro');
  assert.equal(suggestion!.supplierContact, '+225 07 00 00 00 · contact@savonpro.ci');
  assert.equal(suggestion!.estimatedCost, 9 * 2000); // target max(10,6)=10, gap 9
  assert.equal(suggestion!.quantity, 9);
});

test('stockReorder: getStockOrderSuggestion default supplier when none set', () => {
  const item = baseItem({ quantity: 1, minThreshold: 5 });
  const suggestion = getStockOrderSuggestion(item);
  assert.ok(suggestion);
  assert.equal(suggestion!.supplierName, 'Fournisseur non renseigné');
  assert.equal(suggestion!.supplierContact, '');
});

test('stockReorder: formatStockOrderSuggestion renders localized cost', () => {
  const suggestion = {
    item: baseItem({ name: 'Cire', unitCost: 3000 }),
    quantity: 4,
    unit: 'bidons',
    estimatedCost: 12000,
    supplierName: 'Fournisseur X',
    supplierContact: '+225 07 00 00 00',
  };
  assert.match(formatStockOrderSuggestion(suggestion), /Cire · 4 bidons · 12\s000 FCFA/);
});
