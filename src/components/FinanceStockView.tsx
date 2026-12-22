import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Award,
  Clock,
  Copy,
  Download,
  Lock,
  Minus,
  Package,
  Pencil,
  Phone,
  Plus,
  Trash2,
  Wallet,
  ArrowUpRight,
} from 'lucide-react';
import type { FleetClient, InventoryItem, PlanDefinition, Station, WashTicket } from '../types';
import type { FireToast } from '../hooks/appDeps';
import type { InventoryItemPatch } from '../hooks/useInventoryActions';
import { PAYMENT_METHODS } from '../constants';
import { downloadCSV, formatFCFA, getPaymentLabel } from '../utils/format';
import { inventoryItemSchema } from '../lib/validation/schemas';
import { ticketNetAmount, formatXof } from '../lib/p2';
import { getStockOrderSuggestion, isStockAtOrBelowThreshold } from '../lib/stockReorder';

interface Props {
  station: Station;
  tickets: WashTicket[];
  inventory: InventoryItem[];
  clients: FleetClient[];
  plan: PlanDefinition;
  canViewFinancials?: boolean;
  onUpdateStock: (itemId: string, delta: number) => void;
  onAddStockItem: (input: {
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
  }) => void;
  onUpdateStockItem: (itemId: string, patch: InventoryItemPatch) => void;
  onRemoveStockItem: (itemId: string) => void;
  onMarkStockOrdered: (itemId: string) => void;
  onUpgradeClick: () => void;
  fireToast: FireToast;
}

export function FinanceStockView({
  station,
  tickets,
  inventory,
  clients,
  plan,
  canViewFinancials = true,
  onUpdateStock,
  onAddStockItem,
  onUpdateStockItem,
  onRemoveStockItem,
  onMarkStockOrdered,
  onUpgradeClick,
  fireToast,
}: Props) {
  const money = (value: number) => canViewFinancials ? formatFCFA(value) : '•••';
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<InventoryItem['category']>('shampoing');
  const [newQty, setNewQty] = useState(5);
  const [newUnit, setNewUnit] = useState('bidons');
  const [newSupplierName, setNewSupplierName] = useState('');
  const [newSupplierPhone, setNewSupplierPhone] = useState('');
  const [newSupplierEmail, setNewSupplierEmail] = useState('');
  const [newReorderQty, setNewReorderQty] = useState(0);
  const [formError, setFormError] = useState('');
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [editingPatch, setEditingPatch] = useState<InventoryItemPatch>({});
  const [orderingItem, setOrderingItem] = useState<InventoryItem | null>(null);

  const paidTickets = tickets.filter((t) => t.paid && t.status !== 'cancelled');
  const totalRevenue = paidTickets.reduce((s, t) => s + ticketNetAmount(t), 0);
  const unpaidTotal = tickets
    .filter((t) => !t.paid && t.status !== 'cancelled')
    .reduce((s, t) => s + ticketNetAmount(t), 0);

  const paymentBreakdown = PAYMENT_METHODS.map((pm) => {
    const matching = paidTickets.filter((t) => t.paymentMethod === pm.id);
    const total = matching.reduce((s, t) => s + ticketNetAmount(t), 0);
    const pct = totalRevenue > 0 ? Math.round((total / totalRevenue) * 100) : 0;
    return { ...pm, count: matching.length, total, pct };
  });

  const handleExportCSV = () => {
    if (!canViewFinancials) return;
    downloadCSV(
      `caisse-${station.name.toLowerCase().replace(/\s+/g, '-')}.csv`,
      ['Ticket', 'Plaque', 'Client', 'Formule', 'Paiement', 'Payé', 'Montant net FCFA'],
      tickets.map((t) => [
        t.ticketNumber,
        t.plateNumber,
        t.clientName,
        t.formulaName,
        getPaymentLabel(t.paymentMethod),
        t.paid ? 'Oui' : 'Non',
        ticketNetAmount(t),
      ])
    );
  };

  const handleAddItem = () => {
    setFormError('');
    const validation = inventoryItemSchema.safeParse({
      name: newName,
      category: newCategory,
      quantity: newQty,
      unit: newUnit.trim() || 'unités',
      minThreshold: 3,
      unitCost: 0,
      supplierName: newSupplierName,
      supplierPhone: newSupplierPhone,
      supplierEmail: newSupplierEmail,
      reorderQuantity: newReorderQty,
    });
    if (!validation.success) {
      setFormError(validation.error.issues[0]?.message ?? 'Produit invalide.');
      return;
    }
    onAddStockItem({
      name: newName,
      category: newCategory,
      quantity: newQty,
      unit: newUnit.trim() || 'unités',
      minThreshold: 3,
      unitCost: 0,
      supplierName: newSupplierName,
      supplierPhone: newSupplierPhone,
      supplierEmail: newSupplierEmail,
      reorderQuantity: newReorderQty,
    });
    setNewName('');
    setNewSupplierName('');
    setNewSupplierPhone('');
    setNewSupplierEmail('');
    setNewReorderQty(0);
  };

  const lowStockItems = inventory.filter(isStockAtOrBelowThreshold);
  const suggestions = lowStockItems
    .map((item) => getStockOrderSuggestion(item))
    .filter((suggestion): suggestion is NonNullable<typeof suggestion> => Boolean(suggestion));
  const totalSuggestedUnits = suggestions.reduce((sum, s) => sum + s.quantity, 0);
  const totalSuggestedCost = suggestions.reduce((sum, s) => sum + s.estimatedCost, 0);

  const suggestionFor = (item: InventoryItem) => getStockOrderSuggestion(item);
  const [editError, setEditError] = useState('');

  const handleSaveEdit = () => {
    setEditError('');
    if (!editingItem) return;
    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(editingPatch)) {
      if (value !== undefined && value !== null) patch[key] = value;
    }
    const candidate: InventoryItem = {
      ...editingItem,
      ...patch,
      quantity: patch.quantity !== undefined ? Number(patch.quantity) : editingItem.quantity,
      unitCost: patch.unitCost !== undefined ? Number(patch.unitCost) : editingItem.unitCost,
      minThreshold: patch.minThreshold !== undefined ? Number(patch.minThreshold) : editingItem.minThreshold,
      reorderQuantity: patch.reorderQuantity !== undefined ? Number(patch.reorderQuantity) : editingItem.reorderQuantity,
    };
    const validation = inventoryItemSchema.safeParse(candidate);
    if (!validation.success) {
      setEditError(validation.error.issues[0]?.message ?? 'Produit invalide.');
      return;
    }
    onUpdateStockItem(editingItem.id, editingPatch);
    setEditingItem(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900">
            Caisse, stocks & fidélité
          </h1>
          <p className="text-sm text-slate-600">
            Ventilation par mode de paiement en Côte d’Ivoire (Wave, OM, MTN, Moov, Espèces)
          </p>
        </div>
        <button
          type="button"
          onClick={plan.hasAdvancedReports ? handleExportCSV : onUpgradeClick}
          disabled={!canViewFinancials}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
        >
          {plan.hasAdvancedReports ? (
            <>
              <Download className="h-4 w-4" />
              Exporter CSV
            </>
          ) : (
            <>
              <Lock className="h-4 w-4" />
              Export CSV (Plan Pro)
            </>
          )}
        </button>
      </div>

      {/* Revenue breakdown */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 surface-elevated-sky rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Wallet className="h-4 w-4 text-sky-700" />
              <span>Total encaissé</span>
            </div>
            <p className="mt-2 font-display text-3xl font-extrabold text-slate-900 tabular-nums">
              {money(totalRevenue)}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {paidTickets.length} ticket{paidTickets.length > 1 ? 's' : ''} réglé{paidTickets.length > 1 ? 's' : ''}
            </p>
          </div>
          <div className="mt-6 pt-4 border-t border-slate-100">
            <p className="text-xs text-slate-500">Reste à encaisser</p>
            <p className="font-mono text-lg font-bold text-amber-700 tabular-nums">
              {money(unpaidTotal)}
            </p>
          </div>
        </div>

        <div className="lg:col-span-8 surface-elevated rounded-2xl p-6">
          <h2 className="font-display text-base font-bold text-slate-900 mb-4">
            Répartition par moyen de paiement
          </h2>
          <div className="space-y-3.5">
            {paymentBreakdown.map((pm) => (
              <div key={pm.id}>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className={`font-semibold ${pm.colorClass}`}>
                    {pm.label}{' '}
                    <span className="font-normal text-slate-400">({pm.count} ticket{pm.count > 1 ? 's' : ''})</span>
                  </span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {money(pm.total)} · {canViewFinancials ? `${pm.pct}%` : '•••'}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-sky-600 transition-all duration-500"
                    style={{ width: `${pm.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pro-gated modules: Inventory & Loyalty */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Inventory */}
        <section className="lg:col-span-7 surface-elevated rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Stocks produits & consommables
              </h2>
              <p className="text-xs text-slate-500">
                {lowStockItems.length > 0
                  ? `${lowStockItems.length} alerte(s) de stock critique · ${totalSuggestedUnits} ${totalSuggestedUnits > 1 ? 'unités' : 'unité'} à commander`
                  : 'Tous les produits sont à niveau'}
                {totalSuggestedCost > 0 && ` (est. ${formatFCFA(totalSuggestedCost)})`}
              </p>
            </div>
            {!plan.hasInventory && (
              <button
                type="button"
                onClick={onUpgradeClick}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
                Débloquer (Pro)
              </button>
            )}
          </div>

          {!plan.hasInventory ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
              <Lock className="mx-auto h-6 w-6 text-slate-400" />
              <p className="mt-2 text-sm font-semibold text-slate-800">
                Gestion des stocks incluse dans le plan Professionnel
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                Suivez vos bidons de shampoing, cires, sprays intérieurs et chiffons microfibres avec alertes de rupture automatiques.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="divide-y divide-slate-100">
                {inventory.map((item) => {
                  const low = item.quantity <= item.minThreshold;
                  const suggestion = getStockOrderSuggestion(item);
                  return (
                    <div key={item.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {item.name}
                          </span>
                          {low && (
                            <span className="inline-flex items-center gap-1 text-[0.6875rem] font-semibold text-amber-700">
                              <AlertTriangle className="h-3 w-3" />
                              Critique
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 tabular-nums">
                          Seuil d’alerte : {item.minThreshold} {item.unit} · {money(item.unitCost)} / unité
                        </p>
                        {item.supplierName && (
                          <p className="text-[0.625rem] text-slate-500 tabular-nums">
                            Fournisseur : {item.supplierName}
                            {item.supplierPhone && ` · ${item.supplierPhone}`}
                            {item.supplierEmail && ` · ${item.supplierEmail}`}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditingItem(item)}
                          aria-label="Modifier le produit"
                          className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 active:scale-95"
                        >
                          <Pencil className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                        </button>
                        {low && suggestion && (
                          <button
                            type="button"
                            onClick={() => setOrderingItem(item)}
                            aria-label="Commander ce produit"
                            className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-xl border border-amber-200 text-amber-700 hover:bg-amber-50 active:scale-95"
                          >
                            <Package className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemoveStockItem(item.id)}
                          aria-label="Supprimer le produit"
                          className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 active:scale-95"
                        >
                          <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateStock(item.id, -1)}
                          aria-label="Retirer 1"
                          className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 active:scale-95"
                        >
                          <Minus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                        </button>
                        <span className="w-16 text-center font-mono text-xs font-bold tabular-nums text-slate-900">
                          {item.quantity} {item.unit}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateStock(item.id, 1)}
                          aria-label="Ajouter 1"
                          className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 active:scale-95"
                        >
                          <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {orderingItem && (
                <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm" onClick={() => setOrderingItem(null)}>
                  <motion.div
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                    className="absolute inset-x-1/2 bottom-4 -translate-x-1/2 w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl border border-slate-100"
                  >
                    <div className="flex items-center gap-2 mb-3">
                      <Package className="h-5 w-5 text-amber-600" />
                      <h3 className="font-display text-base font-bold text-slate-900">Commander chez {orderingItem.supplierName ?? 'le fournisseur'}</h3>
                    </div>
                    <p className="text-sm font-semibold text-slate-900">{orderingItem.name}</p>
                    {orderingItem.supplierPhone || orderingItem.supplierEmail ? (
                      <p className="mt-1 text-[0.6875rem] text-slate-500">
                        {orderingItem.supplierPhone && `📞 ${orderingItem.supplierPhone}`}{' '}
                        {orderingItem.supplierEmail && `✉️ ${orderingItem.supplierEmail}`}
                      </p>
                    ) : null}
                    <p className="mt-2 text-xs text-slate-600">
                      Commande suggérée : {suggestionFor(orderingItem)?.quantity ?? 0} {orderingItem.unit} · coût estimé {formatXof(suggestionFor(orderingItem)?.estimatedCost ?? 0)}.
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const text = `Commander ${suggestionFor(orderingItem)?.quantity ?? 0} ${orderingItem.unit} de ${orderingItem.name} chez ${orderingItem.supplierName ?? 'fournisseur'}${orderingItem.supplierPhone ? ` (${orderingItem.supplierPhone.replace(/\s/g, '')})` : ''}${orderingItem.supplierEmail ? ` · ${orderingItem.supplierEmail}` : ''}. Coût estimé ${formatXof(suggestionFor(orderingItem)?.estimatedCost ?? 0)}.`;
                          void navigator.clipboard.writeText(text);
                          fireToast('Commande copiée', 'Coller le texte pour envoyer au fournisseur.', 'info', 'cash');
                        }}
                        className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Copy className="h-3.5 w-3.5 mr-1.5" /> Copier la commande
                      </button>
                      {orderingItem.supplierPhone ? (
                        <button
                          type="button"
                          onClick={() => { window.location.href = `tel:${orderingItem.supplierPhone?.replace(/\s/g, '')}`; }}
                          className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Phone className="h-3.5 w-3.5 mr-1.5" /> Appeler le fournisseur
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => { onMarkStockOrdered(orderingItem.id); setOrderingItem(null); }}
                        className="flex-1 rounded-xl bg-amber-600 px-3 py-2 text-xs font-bold text-white hover:bg-amber-700"
                      >
                        <Clock className="h-3.5 w-3.5 mr-1.5" /> Marquer comme commandé
                      </button>
                      <button
                        type="button"
                        onClick={() => setOrderingItem(null)}
                        className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        Fermer
                      </button>
                    </div>
                  </motion.div>
                </div>
              )}

              {editingItem && (
                <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm" onClick={() => setEditingItem(null)}>
                  <motion.div
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                    className="absolute inset-x-1/2 bottom-4 -translate-x-1/2 w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl border border-slate-100"
                  >
                    <div className="flex items-center gap-2 mb-3">
                      <Pencil className="h-5 w-5 text-sky-600" />
                      <h3 className="font-display text-base font-bold text-slate-900">Modifier le produit</h3>
                    </div>
                    <form onSubmit={(event) => { event.preventDefault(); handleSaveEdit(); }} className="space-y-3">
                      <input
                        type="text"
                        value={editingPatch.name ?? editingItem.name}
                        onChange={(e) => setEditingPatch({ ...editingPatch, name: e.target.value })}
                        placeholder="Nom du produit"
                        className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none"
                      />
                      <select
                        value={editingPatch.category ?? editingItem.category}
                        onChange={(e) => setEditingPatch({ ...editingPatch, category: e.target.value as InventoryItem['category'] })}
                        className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none"
                      >
                        <option value="shampoing">Shampoing</option>
                        <option value="cire">Cire</option>
                        <option value="interieur">Intérieur</option>
                        <option value="materiel">Matériel</option>
                      </select>
                      <div className="grid grid-cols-2 gap-3">
                        <input
                          type="number"
                          min={0}
                          value={editingPatch.quantity !== undefined ? String(editingPatch.quantity) : String(editingItem.quantity)}
                          onChange={(e) => setEditingPatch({ ...editingPatch, quantity: Number(e.target.value) || 0 })}
                          placeholder="Quantité"
                          className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs tabular-nums outline-none"
                        />
                        <input
                          type="text"
                          value={editingPatch.unit ?? editingItem.unit}
                          onChange={(e) => setEditingPatch({ ...editingPatch, unit: e.target.value })}
                          placeholder="Unité"
                          className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <input
                          type="number"
                          min={0}
                          value={editingPatch.minThreshold !== undefined ? String(editingPatch.minThreshold) : String(editingItem.minThreshold)}
                          onChange={(e) => setEditingPatch({ ...editingPatch, minThreshold: Number(e.target.value) || 0 })}
                          placeholder="Seuil"
                          className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs tabular-nums outline-none"
                        />
                        <input
                          type="number"
                          min={0}
                          value={editingPatch.unitCost !== undefined ? String(editingPatch.unitCost) : String(editingItem.unitCost)}
                          onChange={(e) => setEditingPatch({ ...editingPatch, unitCost: Number(e.target.value) || 0 })}
                          placeholder="Coût unitaire FCFA"
                          className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs tabular-nums outline-none"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={editingPatch.supplierName ?? editingItem.supplierName ?? ''}
                          onChange={(e) => setEditingPatch({ ...editingPatch, supplierName: e.target.value || undefined })}
                          placeholder="Fournisseur"
                          className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none"
                        />
                        <input
                          type="tel"
                          value={editingPatch.supplierPhone ?? editingItem.supplierPhone ?? ''}
                          onChange={(e) => setEditingPatch({ ...editingPatch, supplierPhone: e.target.value || undefined })}
                          placeholder="Tél fournisseur"
                          className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none"
                        />
                        <input
                          type="email"
                          value={editingPatch.supplierEmail ?? editingItem.supplierEmail ?? ''}
                          onChange={(e) => setEditingPatch({ ...editingPatch, supplierEmail: e.target.value || undefined })}
                          placeholder="E-mail fournisseur"
                          className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none"
                        />
                        <input
                          type="number"
                          min={0}
                          value={editingPatch.reorderQuantity !== undefined ? String(editingPatch.reorderQuantity) : String(editingItem.reorderQuantity ?? 0)}
                          onChange={(e) => setEditingPatch({ ...editingPatch, reorderQuantity: Number(e.target.value) || 0 })}
                          placeholder="Qty commande"
                          className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs tabular-nums outline-none"
                        />
                      </div>
                      {editError && <p role="alert" className="text-xs text-rose-700">{editError}</p>}
                      <div className="flex gap-2 mt-2">
                        <button
                          type="submit"
                          className="flex-1 rounded-xl bg-sky-700 px-3 py-2 text-xs font-bold text-white hover:bg-sky-800"
                        >
                          Enregistrer
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingItem(null)}
                          className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          Annuler
                        </button>
                      </div>
                    </form>
                  </motion.div>
                </div>
              )}

              {formError && <p role="alert" className="col-span-2 text-xs text-rose-700">{formError}</p>}
              <div className="pt-3 border-t border-slate-100 grid grid-cols-2 sm:flex sm:flex-wrap gap-2 col-span-2">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nouveau produit..."
                  className="col-span-2 sm:flex-1 min-w-0 min-h-[42px] sm:min-h-0 rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-sky-600"
                />
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as InventoryItem['category'])}
                  className="min-h-[42px] sm:min-h-0 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none"
                >
                  <option value="shampoing">Shampoing</option>
                  <option value="cire">Cire</option>
                  <option value="interieur">Intérieur</option>
                  <option value="materiel">Matériel</option>
                </select>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={1}
                    value={newQty}
                    onChange={(e) => setNewQty(Number(e.target.value))}
                    className="w-1/2 sm:w-16 min-h-[42px] sm:min-h-0 rounded-xl border border-slate-300 px-2 py-2 text-xs tabular-nums outline-none"
                  />
                  <input
                    type="text"
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                    placeholder="unité"
                    className="w-1/2 sm:w-20 min-h-[42px] sm:min-h-0 rounded-xl border border-slate-300 px-2 py-2 text-xs outline-none"
                  />
                </div>
                <div className="flex gap-2 col-span-2 sm:flex-1 min-w-0 sm:min-h-0">
                  <input
                    type="text"
                    value={newSupplierName}
                    onChange={(e) => setNewSupplierName(e.target.value)}
                    placeholder="Fournisseur"
                    className="min-h-[42px] sm:min-h-0 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none"
                  />
                  <input
                    type="tel"
                    value={newSupplierPhone}
                    onChange={(e) => setNewSupplierPhone(e.target.value)}
                    placeholder="Tél fournisseur"
                    className="min-h-[42px] sm:min-h-0 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none"
                  />
                  <input
                    type="number"
                    min={0}
                    value={newReorderQty}
                    onChange={(e) => setNewReorderQty(Number(e.target.value))}
                    placeholder="Qty cmd"
                    className="min-h-[42px] sm:min-h-0 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs tabular-nums outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddItem}
                  className="col-span-2 sm:col-span-1 min-h-[42px] sm:min-h-0 rounded-xl bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800 whitespace-nowrap"
                >
                  Ajouter
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Loyalty / Fleets */}
        <section className="lg:col-span-5 surface-elevated rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-amber-600" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Fidélité & flottes (VTC)
              </h2>
            </div>
            {!plan.hasFleetLoyalty && (
              <span className="text-xs font-medium text-amber-700">Plan Pro</span>
            )}
          </div>

          {!plan.hasFleetLoyalty ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
              <Lock className="mx-auto h-6 w-6 text-slate-400" />
              <p className="mt-2 text-sm font-semibold text-slate-800">
                Programme fidélité réservé au Plan Pro
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Fidélisez vos clients réguliers et vos partenaires flottes Yango / entreprises (ex. 10e lavage offert).
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {clients.map((c) => {
                const progress = Math.min(100, Math.round(((c.washesCount % c.freeWashThreshold) / c.freeWashThreshold) * 100));
                const freeReady = c.washesCount >= c.freeWashThreshold;
                return (
                  <div key={c.id} className="rounded-xl border border-slate-200 p-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 truncate">{c.name}</p>
                      <span className="font-mono text-xs font-bold text-slate-900 tabular-nums shrink-0">
                        {money(c.totalSpent)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">{c.company || c.phone}</p>
                    <div className="mt-2.5 flex items-center justify-between text-[0.6875rem] mb-1">
                      <span className="text-slate-600 tabular-nums">
                        {c.washesCount} lavages cumulés
                      </span>
                      <span className={freeReady ? 'font-semibold text-emerald-700' : 'text-slate-500'}>
                        {freeReady ? '1 lavage offert dispo !' : `${c.freeWashThreshold - (c.washesCount % c.freeWashThreshold)} avant gratuit`}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${freeReady ? 'bg-emerald-600' : 'bg-amber-500'}`}
                        style={{ width: `${freeReady ? 100 : progress}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
