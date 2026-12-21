import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Clock3, Lock, Plus, Save, Trash2 } from 'lucide-react';
import { VEHICLE_TYPES } from '../constants';
import type {
  ManagerPermissions,
  Station,
  StationFormulaPricing,
  StationPricing,
  VehicleType,
} from '../types';
import { formatFCFA } from '../utils/format';
import { getStationPricing } from '../utils/p1';
import { pricingFormulaSchema } from '../lib/validation/schemas';
import { EmptyState } from './QueryState';

interface Props {
  station: Station;
  permissions: Pick<ManagerPermissions, 'canManagePricing'>;
  onUpdatePricing: (pricing: StationPricing) => void;
}

function uniqueCategories(values: Array<string | undefined>): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const name = value?.trim();
    const key = name?.toLocaleLowerCase();
    if (!name || !key || seen.has(key)) continue;
    seen.add(key);
    result.push(name);
  }
  return result;
}

function clonePricing(station: Station): StationPricing {
  const source = getStationPricing(station);
  const formulas = source.formulas.map((formula) => ({
    ...formula,
    vehiclePrices: { ...formula.vehiclePrices },
  }));
  const categories = uniqueCategories([
    ...(source.categories ?? []),
    ...formulas.map((formula) => formula.category || 'Autres'),
  ]);
  return { formulas, categories };
}

function vehiclePrices(basePrice: number): StationFormulaPricing['vehiclePrices'] {
  return Object.fromEntries(
    VEHICLE_TYPES.map((vehicle) => [
      vehicle.id,
      Math.max(0, Math.round((basePrice * vehicle.multiplier) / 100) * 100),
    ])
  );
}

function emptyFormula(): StationFormulaPricing {
  const basePrice = 2000;
  return {
    formulaId: `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    category: 'Lavage',
    name: '',
    description: '',
    basePrice,
    estimatedMinutes: 30,
    enabled: true,
    vehiclePrices: vehiclePrices(basePrice),
  };
}

function validate(formulas: StationFormulaPricing[], categories: string[]): string {
  const categoryNames = new Set<string>();
  for (const category of categories) {
    const normalized = category.trim().toLocaleLowerCase();
    if (!normalized || category.trim().length > 60) return 'Chaque catégorie doit contenir entre 1 et 60 caractères.';
    if (categoryNames.has(normalized)) return 'Les noms de catégories doivent être uniques.';
    categoryNames.add(normalized);
  }
  const ids = new Set<string>();
  for (const formula of formulas) {
    if (!formula.formulaId.trim() || ids.has(formula.formulaId)) return 'Chaque formule doit avoir un identifiant unique.';
    if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/.test(formula.formulaId)) return 'L’identifiant de formule est invalide.';
    ids.add(formula.formulaId);
    const validation = pricingFormulaSchema.safeParse(formula);
    if (!validation.success) {
      return validation.error.issues[0]?.message ?? `La formule ${formula.formulaId} est invalide.`;
    }
  }
  return '';
}

export function PricingCatalogView({ station, permissions, onUpdatePricing }: Props) {
  const [pricing, setPricing] = useState<StationPricing>(() => clonePricing(station));
  const [creating, setCreating] = useState(false);
  const [categoryDraft, setCategoryDraft] = useState('');
  const [editingCategory, setEditingCategory] = useState<{ original: string; value: string } | null>(null);
  const [confirmDeleteCategory, setConfirmDeleteCategory] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [draft, setDraft] = useState<StationFormulaPricing>(emptyFormula);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const canManage = permissions.canManagePricing;
  const categories = uniqueCategories([
    ...(pricing.categories ?? []),
    ...pricing.formulas.map((formula) => formula.category || 'Autres'),
  ]);
  const categoryListId = `service-categories-${station.id}`;

  const stationPricingSignature = JSON.stringify(station.pricing ?? null);
  useEffect(() => {
    setPricing(clonePricing(station));
    setCreating(false);
    setCategoryDraft('');
    setEditingCategory(null);
    setConfirmDeleteCategory(null);
    setConfirmDeleteId(null);
    setError('');
  }, [station.id, stationPricingSignature]);
  useEffect(() => {
    setMessage('');
  }, [station.id]);

  const updateFormula = (formulaId: string, patch: Partial<StationFormulaPricing>) => {
    setPricing((previous) => ({
      formulas: previous.formulas.map((formula) => formula.formulaId === formulaId ? { ...formula, ...patch } : formula),
    }));
    setMessage('');
  };

  const save = (next = pricing) => {
    const normalizedFormulas = next.formulas.map((formula) => ({
      ...formula,
      category: formula.category?.trim() || 'Autres',
      name: formula.name.trim(),
      description: formula.description.trim(),
      basePrice: Math.round(formula.basePrice),
      estimatedMinutes: Math.round(formula.estimatedMinutes),
      vehiclePrices: Object.fromEntries(
        Object.entries(formula.vehiclePrices ?? {}).map(([key, value]) => [key, Math.round(value)])
      ),
    }));
    const normalizedCategories = uniqueCategories([
      ...(next.categories ?? []),
      ...normalizedFormulas.map((formula) => formula.category),
    ]);
    const validationError = validate(normalizedFormulas, normalizedCategories);
    if (validationError) {
      setError(validationError);
      return false;
    }
    const normalized: StationPricing = {
      formulas: normalizedFormulas,
      categories: normalizedCategories,
    };
    onUpdatePricing(normalized);
    setPricing(normalized);
    setError('');
    setMessage('Catalogue de tarifs enregistré pour les nouveaux tickets.');
    return true;
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save();
  };

  const createFormula = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.name.trim()) {
      setError('Renseignez le nom de la nouvelle formule.');
      return;
    }
    if (pricing.formulas.some((formula) => formula.formulaId === draft.formulaId)) {
      setError('Cet identifiant de formule existe déjà.');
      return;
    }
    const next = { formulas: [...pricing.formulas, draft] };
    if (save(next)) {
      setDraft(emptyFormula());
      setCreating(false);
    }
  };

  const createCategory = (event: FormEvent) => {
    event.preventDefault();
    const name = categoryDraft.trim();
    if (!name) {
      setError('Renseignez le nom de la catégorie.');
      return;
    }
    if (categories.some((category) => category.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setError('Cette catégorie existe déjà.');
      return;
    }
    if (save({ ...pricing, categories: [...categories, name] })) {
      setCategoryDraft('');
    }
  };

  const renameCategory = (event: FormEvent) => {
    event.preventDefault();
    if (!editingCategory) return;
    const name = editingCategory.value.trim();
    if (!name) {
      setError('Renseignez le nouveau nom de la catégorie.');
      return;
    }
    if (categories.some((category) => category.toLocaleLowerCase() === name.toLocaleLowerCase()
      && category.toLocaleLowerCase() !== editingCategory.original.toLocaleLowerCase())) {
      setError('Une catégorie portant ce nom existe déjà.');
      return;
    }
    const next: StationPricing = {
      categories: categories.map((category) => category === editingCategory.original ? name : category),
      formulas: pricing.formulas.map((formula) => formula.category?.trim().toLocaleLowerCase() === editingCategory.original.toLocaleLowerCase()
        ? { ...formula, category: name }
        : formula),
    };
    if (save(next)) setEditingCategory(null);
  };

  const removeCategory = (category: string) => {
    if (!canManage) return;
    const isUsed = pricing.formulas.some((formula) => formula.category?.trim().toLocaleLowerCase() === category.toLocaleLowerCase());
    if (isUsed) {
      setError('Réaffectez ou supprimez les prestations de cette catégorie avant de la supprimer.');
      setConfirmDeleteCategory(null);
      return;
    }
    if (confirmDeleteCategory !== category) {
      setConfirmDeleteCategory(category);
      return;
    }
    const next: StationPricing = {
      ...pricing,
      categories: categories.filter((item) => item !== category),
    };
    if (save(next)) setConfirmDeleteCategory(null);
  };

  const removeFormula = (formula: StationFormulaPricing) => {
    if (!canManage) return;
    if (confirmDeleteId !== formula.formulaId) {
      setConfirmDeleteId(formula.formulaId);
      return;
    }
    const next = { formulas: pricing.formulas.filter((item) => item.formulaId !== formula.formulaId) };
    if (save(next)) {
      setPricing(next);
      setConfirmDeleteId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900">Formules & Tarifs</h1>
          <p className="mt-1 text-sm text-slate-600">Catalogue {station.name} · durées estimées et grille par type de véhicule</p>
        </div>
        <button
          type="button"
          disabled={!canManage}
          onClick={() => { setCreating(true); setError(''); setMessage(''); }}
          className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-40"
        ><Plus className="h-4 w-4" />Nouvelle formule</button>
      </div>

      {!canManage && <p className="flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800"><Lock className="h-4 w-4" />Lecture seule : la permission de gestion des tarifs est requise.</p>}
      {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"><AlertCircle className="h-4 w-4" />{error}</div>}
      {message && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"><CheckCircle2 className="h-4 w-4" />{message}</div>}

      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">Catégories de services</h2>
            <p className="mt-1 text-xs text-slate-500">Créez et renommez vos catégories. Pour supprimer une catégorie, réaffectez d’abord ses prestations.</p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-600">{categories.length} catégorie(s)</span>
        </div>
        {canManage && (
          <form onSubmit={createCategory} className="mt-4 flex flex-wrap gap-2">
            <input
              value={categoryDraft}
              onChange={(event) => setCategoryDraft(event.target.value)}
              maxLength={60}
              aria-label="Nom de la nouvelle catégorie"
              placeholder="Ex. Lavage, intérieur, detailing"
              className="min-w-[220px] flex-1 rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
            <button type="submit" className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-bold text-white">
              <Plus className="h-4 w-4" />Ajouter une catégorie
            </button>
          </form>
        )}
        {categories.length > 0 ? (
          <ul className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-100">
            {categories.map((category) => {
              const usageCount = pricing.formulas.filter((formula) => formula.category?.trim().toLocaleLowerCase() === category.toLocaleLowerCase()).length;
              const isEditing = editingCategory?.original === category;
              const isConfirmingDelete = confirmDeleteCategory === category;
              return (
                <li key={category} className="flex flex-wrap items-center justify-between gap-3 px-3 py-3">
                  {isEditing ? (
                    <form onSubmit={renameCategory} className="flex min-w-[240px] flex-1 flex-wrap gap-2">
                      <input
                        autoFocus
                        value={editingCategory.value}
                        onChange={(event) => setEditingCategory({ ...editingCategory, value: event.target.value })}
                        maxLength={60}
                        aria-label={`Renommer la catégorie ${category}`}
                        className="min-w-[180px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <button type="submit" className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white">Enregistrer</button>
                      <button type="button" onClick={() => setEditingCategory(null)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600">Annuler</button>
                    </form>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-800">{category}</span>
                      <span className="text-[11px] text-slate-400">{usageCount} prestation(s)</span>
                    </div>
                  )}
                  {!isEditing && canManage && (
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => { setEditingCategory({ original: category, value: category }); setConfirmDeleteCategory(null); setError(''); }} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">Renommer</button>
                      {isConfirmingDelete ? (
                        <>
                          <button type="button" onClick={() => removeCategory(category)} className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white">Confirmer</button>
                          <button type="button" onClick={() => setConfirmDeleteCategory(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600">Annuler</button>
                        </>
                      ) : (
                        <button type="button" disabled={usageCount > 0} onClick={() => removeCategory(category)} aria-label={`Supprimer la catégorie ${category}`} title={usageCount ? 'Réaffectez les prestations avant de supprimer cette catégorie.' : 'Supprimer la catégorie'} className="rounded-lg border border-rose-100 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40">Supprimer</button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-4 rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">Aucune catégorie. Ajoutez-en une, ou créez une prestation avec sa catégorie.</p>
        )}
      </section>

      <datalist id={categoryListId}>
        {categories.map((category) => <option key={category} value={category} />)}
      </datalist>

      {creating && canManage && (
        <form onSubmit={createFormula} className="rounded-3xl border border-sky-200 bg-sky-50/60 p-5">
          <h2 className="font-display text-lg font-bold text-slate-900">Créer une formule personnalisée</h2>
          <p className="mt-1 text-xs text-slate-600">La formule apparaîtra dans le catalogue des nouveaux tickets après enregistrement.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-700">Catégorie<input list={categoryListId} maxLength={60} required value={draft.category ?? ''} onChange={(event) => setDraft({ ...draft, category: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm" placeholder="Ex. Lavage, intérieur, detailing" /></label>
            <label className="text-xs font-semibold text-slate-700">Prestation<input required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm" placeholder="Ex. Lavage flotte" /></label>
            <label className="text-xs font-semibold text-slate-700">Description<input value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm" placeholder="Prestations incluses" /></label>
            <label className="text-xs font-semibold text-slate-700">Prix de base (berline)<input type="number" min="0" step="1" required value={draft.basePrice} onChange={(event) => { const parsed = Number(event.target.value); const basePrice = Number.isFinite(parsed) ? Math.max(0, Math.round(parsed)) : 0; setDraft({ ...draft, basePrice, vehiclePrices: vehiclePrices(basePrice) }); }} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm" /></label>
            <label className="text-xs font-semibold text-slate-700">Durée estimée (minutes)<input type="number" min="5" max="600" required value={draft.estimatedMinutes} onChange={(event) => setDraft({ ...draft, estimatedMinutes: Number(event.target.value) })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm" /></label>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {VEHICLE_TYPES.map((vehicle) => <label key={vehicle.id} className="text-[11px] font-semibold text-slate-600">{vehicle.label}<input aria-label={`Nouvelle formule ${vehicle.label}`} type="number" min="0" value={draft.vehiclePrices?.[vehicle.id] ?? 0} onChange={(event) => setDraft({ ...draft, vehiclePrices: { ...draft.vehiclePrices, [vehicle.id]: Number(event.target.value) } })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 font-mono text-xs" /></label>)}
          </div>
          <div className="mt-4 flex gap-2"><button type="submit" className="rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-bold text-white">Créer et enregistrer</button><button type="button" onClick={() => setCreating(false)} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600">Annuler</button></div>
        </form>
      )}

      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500">{pricing.formulas.length} formule(s) · les tickets existants conservent leur formule et leur prix.</p>
          <button type="submit" disabled={!canManage} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-40"><Save className="h-4 w-4" />Enregistrer le catalogue</button>
        </div>
        <div className="space-y-4">
          {pricing.formulas.map((formula) => (
            <section key={formula.formulaId} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className={`mt-1 h-2.5 w-2.5 rounded-full ${formula.enabled ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-slate-900">{formula.name || 'Prestation sans nom'}</h2>
                      <span className="rounded-full bg-sky-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-sky-800">{formula.category?.trim() || 'Autres'}</span>
                    </div>
                    <p className="mt-1 text-[11px] font-mono text-slate-400">{formula.formulaId}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-600"><input type="checkbox" disabled={!canManage} checked={formula.enabled} onChange={(event) => updateFormula(formula.formulaId, { enabled: event.target.checked })} />Active</label>
                  {confirmDeleteId === formula.formulaId ? (
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => removeFormula(formula)} className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700">Confirmer</button>
                      <button type="button" onClick={() => setConfirmDeleteId(null)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600">Annuler</button>
                    </div>
                  ) : (
                    <button type="button" disabled={!canManage} onClick={() => removeFormula(formula)} aria-label={`Supprimer ${formula.name}`} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"><Trash2 className="h-4 w-4" /></button>
                  )}
                </div>
              </div>
              <fieldset disabled={!canManage} className="mt-4 space-y-4 disabled:opacity-70">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-600">Catégorie<input list={categoryListId} maxLength={60} value={formula.category ?? ''} onChange={(event) => updateFormula(formula.formulaId, { category: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" placeholder="Ex. Lavage, intérieur, detailing" /></label>
                  <label className="text-xs font-semibold text-slate-600">Prestation<input value={formula.name} onChange={(event) => updateFormula(formula.formulaId, { name: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" /></label>
                  <label className="text-xs font-semibold text-slate-600">Description<input value={formula.description} onChange={(event) => updateFormula(formula.formulaId, { description: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" /></label>
                  <label className="text-xs font-semibold text-slate-600">Prix de base<input type="number" min="0" value={formula.basePrice} onChange={(event) => updateFormula(formula.formulaId, { basePrice: Number(event.target.value) })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm" /></label>
                  <label className="text-xs font-semibold text-slate-600"><span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5" />Durée estimée</span><input type="number" min="5" max="600" value={formula.estimatedMinutes} onChange={(event) => updateFormula(formula.formulaId, { estimatedMinutes: Number(event.target.value) })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" /></label>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-600">Grille tarifaire par véhicule</p>
                  <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-5">
                    {VEHICLE_TYPES.map((vehicle: { id: VehicleType; label: string }) => <label key={vehicle.id} className="text-[11px] text-slate-500">{vehicle.label}<input aria-label={`${formula.name} ${vehicle.label}`} type="number" min="0" value={formula.vehiclePrices?.[vehicle.id] ?? formula.basePrice} onChange={(event) => updateFormula(formula.formulaId, { vehiclePrices: { ...formula.vehiclePrices, [vehicle.id]: Number(event.target.value) } })} className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 font-mono text-xs" /><span className="mt-1 block text-[10px] text-slate-400">{formatFCFA(formula.vehiclePrices?.[vehicle.id] ?? formula.basePrice)}</span></label>)}
                  </div>
                </div>
              </fieldset>
            </section>
          ))}
          {pricing.formulas.length === 0 && <EmptyState title="Aucune formule active" message="Créez une formule pour les nouveaux tickets." />}
        </div>
      </form>
    </div>
  );
}
