import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Car,
  Copy,
  FolderKanban,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BaseVehicleType,
  ServiceCategoryDefinition,
  ServiceDefinition,
  ServicePackage,
  ServicePricingMode,
  ServiceTypeDefinition,
  StationFormulaPricing,
  VehicleCategoryDefinition,
} from '../../types';
import {
  STATION_TAXONOMY_PRESETS,
  TAXONOMY_COLOR_PALETTE,
  getDefaultServiceTypes,
  getDefaultVehicleCategories,
  getTaxonomyColorStyle,
  slugifyTaxonomyId,
  type StationTaxonomyPreset,
} from '../../lib/serviceCatalog';
import {
  serviceCategoryDefinitionSchema,
  serviceTypeDefinitionSchema,
  vehicleCategoryDefinitionSchema,
} from '../../lib/validation/schemas';
import { formatDuration } from '../../utils/format';

type SubTab = 'vehicles' | 'types' | 'categories';

const PRICING_MODE_LABELS: Record<ServicePricingMode, string> = {
  by_vehicle: 'Par véhicule',
  fixed: 'Prix fixe',
  by_quantity: 'Par quantité',
  on_quote: 'Sur devis',
};

const BASE_VEHICLE_OPTIONS: Array<{ value: BaseVehicleType; label: string }> = [
  { value: 'moto', label: 'Moto / 2 roues' },
  { value: 'berline', label: 'Berline / Citadine' },
  { value: 'suv', label: 'SUV / 4x4' },
  { value: 'pickup', label: 'Pick-up / Utilitaire' },
  { value: 'minibus', label: 'Minibus / Van' },
  { value: 'truck', label: 'Camion / Poids lourd' },
];

function ColorSwatches({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (color: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Couleur">
      {TAXONOMY_COLOR_PALETTE.map((item) => {
        const selected = value === item.key;
        return (
          <button
            key={item.key}
            type="button"
            disabled={disabled}
            aria-label={item.label}
            aria-checked={selected}
            role="radio"
            title={item.label}
            onClick={() => onChange(item.key)}
            className={`h-5 w-5 rounded-full transition-transform ${item.swatch} ${
              selected ? 'ring-2 ring-slate-900 ring-offset-2 scale-110' : 'opacity-75 hover:opacity-100'
            } disabled:opacity-40`}
          />
        );
      })}
    </div>
  );
}

interface Props {
  vehicleCategories: VehicleCategoryDefinition[];
  serviceTypes: ServiceTypeDefinition[];
  serviceCategories: ServiceCategoryDefinition[];
  services: ServiceDefinition[];
  packages: ServicePackage[];
  formulas: StationFormulaPricing[];
  canManage: boolean;
  onSaveVehicleCategories: (next: VehicleCategoryDefinition[], message?: string) => boolean;
  onSaveServiceTypes: (next: ServiceTypeDefinition[], message?: string) => boolean;
  onSaveServiceCategories: (
    next: ServiceCategoryDefinition[],
    options?: { rename?: { from: string; to: string }; message?: string }
  ) => boolean;
  onApplyPreset: (preset: StationTaxonomyPreset) => void;
}

export function CatalogTaxonomyTab({
  vehicleCategories,
  serviceTypes,
  serviceCategories,
  services,
  packages,
  formulas,
  canManage,
  onSaveVehicleCategories,
  onSaveServiceTypes,
  onSaveServiceCategories,
  onApplyPreset,
}: Props) {
  const [subTab, setSubTab] = useState<SubTab>('vehicles');
  const [localError, setLocalError] = useState('');

  // Vehicle category forms
  const [creatingVehicle, setCreatingVehicle] = useState(false);
  const [editingVehicleId, setEditingVehicleId] = useState<string | null>(null);
  const [vehicleDraft, setVehicleDraft] = useState<VehicleCategoryDefinition>({
    id: '',
    label: '',
    shortLabel: '',
    description: '',
    multiplier: 1,
    baseType: 'berline',
    color: 'sky',
    enabled: true,
    sortOrder: 0,
    isCustom: true,
  });

  // Service type forms
  const [creatingType, setCreatingType] = useState(false);
  const [editingTypeId, setEditingTypeId] = useState<string | null>(null);
  const [typeDraft, setTypeDraft] = useState<ServiceTypeDefinition>({
    id: '',
    name: '',
    description: '',
    color: 'sky',
    defaultPricingMode: 'by_vehicle',
    defaultEstimatedMinutes: 30,
    enabled: true,
    sortOrder: 0,
    isCustom: true,
  });

  // Service category forms
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [categoryTypeFilter, setCategoryTypeFilter] = useState('all');
  const [categoryDraft, setCategoryDraft] = useState<ServiceCategoryDefinition>({
    id: '',
    name: '',
    description: '',
    color: 'sky',
    serviceTypeId: serviceTypes[0]?.id ?? 'lavage_exterieur',
    enabled: true,
    sortOrder: 0,
    isCustom: true,
  });

  const enabledVehicleCount = useMemo(
    () => vehicleCategories.filter((v) => v.enabled !== false).length,
    [vehicleCategories]
  );

  const serviceTypeById = useMemo(
    () => new Map(serviceTypes.map((t) => [t.id, t])),
    [serviceTypes]
  );

  const vehicleUsage = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of services) {
      if (s.archived) continue;
      for (const vid of s.compatibleVehicles) map.set(vid, (map.get(vid) ?? 0) + 1);
    }
    for (const p of packages) {
      if (p.archived) continue;
      for (const vid of p.compatibleVehicles) map.set(vid, (map.get(vid) ?? 0) + 1);
    }
    return map;
  }, [services, packages]);

  const typeUsage = useMemo(() => {
    const map = new Map<string, { categories: number; services: number; packages: number }>();
    const bump = (id: string | undefined, key: 'categories' | 'services' | 'packages') => {
      if (!id) return;
      const cur = map.get(id) ?? { categories: 0, services: 0, packages: 0 };
      cur[key] += 1;
      map.set(id, cur);
    };
    for (const c of serviceCategories) bump(c.serviceTypeId, 'categories');
    for (const s of services) if (!s.archived) bump(s.serviceTypeId, 'services');
    for (const p of packages) if (!p.archived) bump(p.serviceTypeId, 'packages');
    return map;
  }, [serviceCategories, services, packages]);

  const categoryUsage = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of services) {
      const k = s.category.trim().toLocaleLowerCase('fr-FR');
      map.set(k, (map.get(k) ?? 0) + 1);
    }
    for (const f of formulas) {
      const k = (f.category?.trim() || 'Autres').toLocaleLowerCase('fr-FR');
      map.set(k, (map.get(k) ?? 0) + 1);
    }
    return map;
  }, [services, formulas]);

  const filteredCategories = useMemo(() => {
    if (categoryTypeFilter === 'all') return serviceCategories;
    if (categoryTypeFilter === 'none') return serviceCategories.filter((c) => !c.serviceTypeId);
    return serviceCategories.filter((c) => c.serviceTypeId === categoryTypeFilter);
  }, [serviceCategories, categoryTypeFilter]);

  /* ---------------- Helpers: reorder ---------------- */
  const moveItem = <T extends { sortOrder?: number }>(list: T[], index: number, delta: -1 | 1): T[] => {
    const target = index + delta;
    if (target < 0 || target >= list.length) return list;
    const copy = [...list];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved!);
    return copy.map((item, idx) => ({ ...item, sortOrder: idx }));
  };

  /* ---------------- Vehicle Category Handlers ---------------- */
  const openCreateVehicle = () => {
    setLocalError('');
    setEditingVehicleId(null);
    setVehicleDraft({
      id: '',
      label: '',
      shortLabel: '',
      description: '',
      multiplier: 1.1,
      baseType: 'berline',
      color: 'cyan',
      enabled: true,
      sortOrder: vehicleCategories.length,
      isCustom: true,
    });
    setCreatingVehicle(true);
  };

  const openEditVehicle = (item: VehicleCategoryDefinition) => {
    setLocalError('');
    setCreatingVehicle(false);
    setEditingVehicleId(item.id);
    setVehicleDraft({
      ...item,
      baseType: item.baseType ?? 'berline',
      color: item.color ?? 'slate',
      enabled: item.enabled !== false,
    });
  };

  const submitVehicle = (event: FormEvent) => {
    event.preventDefault();
    setLocalError('');
    const label = vehicleDraft.label.trim();
    const shortLabel = vehicleDraft.shortLabel.trim() || label.slice(0, 14);
    const isNew = creatingVehicle;
    let id = isNew ? (vehicleDraft.id.trim() || slugifyTaxonomyId(label, 'veh')) : editingVehicleId!;
    if (isNew) {
      let candidateId = id;
      let suffix = 2;
      while (vehicleCategories.some((v) => v.id === candidateId)) {
        candidateId = `${id}_${suffix++}`;
      }
      id = candidateId;
    }
    const candidate: VehicleCategoryDefinition = {
      ...vehicleDraft,
      id,
      label,
      shortLabel,
      description: vehicleDraft.description.trim(),
      multiplier: Number(vehicleDraft.multiplier) || 1,
      enabled: vehicleDraft.enabled !== false,
      sortOrder: isNew ? vehicleCategories.length : (vehicleDraft.sortOrder ?? 0),
    };
    const parsed = vehicleCategoryDefinitionSchema.safeParse(candidate);
    if (!parsed.success) {
      setLocalError(parsed.error.issues[0]?.message ?? 'Catégorie de véhicule invalide.');
      return;
    }
    if (
      vehicleCategories.some(
        (v) => v.id !== id && v.label.trim().toLocaleLowerCase('fr-FR') === label.toLocaleLowerCase('fr-FR')
      )
    ) {
      setLocalError('Une catégorie de véhicule porte déjà ce nom.');
      return;
    }
    if (!isNew && candidate.enabled === false && enabledVehicleCount <= 1) {
      const current = vehicleCategories.find((v) => v.id === id);
      if (current?.enabled !== false) {
        setLocalError('Au moins une catégorie de véhicule doit rester active.');
        return;
      }
    }
    const next = isNew
      ? [...vehicleCategories, candidate]
      : vehicleCategories.map((v) => (v.id === id ? candidate : v));
    if (onSaveVehicleCategories(next, isNew ? `Catégorie « ${label} » ajoutée.` : `Catégorie « ${label} » mise à jour.`)) {
      setCreatingVehicle(false);
      setEditingVehicleId(null);
    }
  };

  const toggleVehicle = (item: VehicleCategoryDefinition) => {
    setLocalError('');
    const willEnable = item.enabled === false;
    if (!willEnable && enabledVehicleCount <= 1) {
      setLocalError('Au moins une catégorie de véhicule doit rester active.');
      return;
    }
    onSaveVehicleCategories(
      vehicleCategories.map((v) => (v.id === item.id ? { ...v, enabled: willEnable } : v)),
      willEnable ? `« ${item.label} » activée.` : `« ${item.label} » masquée des nouveaux tickets.`
    );
  };

  const duplicateVehicle = (item: VehicleCategoryDefinition) => {
    setLocalError('');
    const label = `${item.label} (perso)`;
    let id = slugifyTaxonomyId(`${item.id}_perso`, 'veh');
    let suffix = 2;
    while (vehicleCategories.some((v) => v.id === id)) id = `${slugifyTaxonomyId(item.id, 'veh')}_${suffix++}`;
    const copy: VehicleCategoryDefinition = {
      ...item,
      id,
      label,
      shortLabel: item.shortLabel.slice(0, 12),
      enabled: true,
      sortOrder: vehicleCategories.length,
      isCustom: true,
    };
    onSaveVehicleCategories([...vehicleCategories, copy], `Catégorie « ${label} » dupliquée.`);
  };

  const deleteVehicle = (item: VehicleCategoryDefinition) => {
    setLocalError('');
    if (!item.isCustom) {
      setLocalError('Les catégories de base ne peuvent pas être supprimées : désactivez-les si votre station ne les traite pas.');
      return;
    }
    if (item.enabled !== false && enabledVehicleCount <= 1) {
      setLocalError('Au moins une catégorie de véhicule doit rester active.');
      return;
    }
    onSaveVehicleCategories(
      vehicleCategories.filter((v) => v.id !== item.id).map((v, idx) => ({ ...v, sortOrder: idx })),
      `Catégorie « ${item.label} » supprimée.`
    );
  };

  const restoreDefaultVehicles = () => {
    setLocalError('');
    const defaults = getDefaultVehicleCategories();
    const existingIds = new Set(vehicleCategories.map((v) => v.id));
    const merged = vehicleCategories.map((v) => (v.isCustom ? v : { ...v, enabled: true }));
    for (const def of defaults) {
      if (!existingIds.has(def.id)) {
        merged.push({ ...def, sortOrder: merged.length });
      }
    }
    onSaveVehicleCategories(
      merged.map((v, idx) => ({ ...v, sortOrder: idx })),
      'Catégories de véhicules par défaut réactivées (vos ajouts sont conservés).'
    );
  };

  /* ---------------- Service Type Handlers ---------------- */
  const openCreateType = () => {
    setLocalError('');
    setEditingTypeId(null);
    setTypeDraft({
      id: '',
      name: '',
      description: '',
      color: 'violet',
      defaultPricingMode: 'by_vehicle',
      defaultEstimatedMinutes: 30,
      enabled: true,
      sortOrder: serviceTypes.length,
      isCustom: true,
    });
    setCreatingType(true);
  };

  const openEditType = (item: ServiceTypeDefinition) => {
    setLocalError('');
    setCreatingType(false);
    setEditingTypeId(item.id);
    setTypeDraft({ ...item });
  };

  const submitType = (event: FormEvent) => {
    event.preventDefault();
    setLocalError('');
    const name = typeDraft.name.trim();
    const isNew = creatingType;
    let id = isNew ? (typeDraft.id.trim() || slugifyTaxonomyId(name, 'type')) : editingTypeId!;
    if (isNew) {
      let candidateId = id;
      let suffix = 2;
      while (serviceTypes.some((t) => t.id === candidateId)) candidateId = `${id}_${suffix++}`;
      id = candidateId;
    }
    const candidate: ServiceTypeDefinition = {
      ...typeDraft,
      id,
      name,
      description: typeDraft.description?.trim() || '',
      defaultEstimatedMinutes: Math.max(5, Math.min(1440, Math.round(Number(typeDraft.defaultEstimatedMinutes) || 30))),
      sortOrder: isNew ? serviceTypes.length : typeDraft.sortOrder,
    };
    const parsed = serviceTypeDefinitionSchema.safeParse(candidate);
    if (!parsed.success) {
      setLocalError(parsed.error.issues[0]?.message ?? 'Type de prestation invalide.');
      return;
    }
    if (
      serviceTypes.some(
        (t) => t.id !== id && t.name.trim().toLocaleLowerCase('fr-FR') === name.toLocaleLowerCase('fr-FR')
      )
    ) {
      setLocalError('Un type de prestation porte déjà ce nom.');
      return;
    }
    const next = isNew
      ? [...serviceTypes, candidate]
      : serviceTypes.map((t) => (t.id === id ? candidate : t));
    if (onSaveServiceTypes(next, isNew ? `Type « ${name} » créé.` : `Type « ${name} » mis à jour.`)) {
      setCreatingType(false);
      setEditingTypeId(null);
    }
  };

  const duplicateType = (item: ServiceTypeDefinition) => {
    setLocalError('');
    const name = `${item.name} (copie)`;
    let id = slugifyTaxonomyId(`${item.id}_copie`, 'type');
    let suffix = 2;
    while (serviceTypes.some((t) => t.id === id)) id = `${slugifyTaxonomyId(item.id, 'type')}_${suffix++}`;
    onSaveServiceTypes(
      [...serviceTypes, { ...item, id, name, enabled: true, sortOrder: serviceTypes.length, isCustom: true }],
      `Type « ${name} » dupliqué.`
    );
  };

  const deleteType = (item: ServiceTypeDefinition) => {
    setLocalError('');
    const usage = typeUsage.get(item.id);
    const total = (usage?.categories ?? 0) + (usage?.services ?? 0) + (usage?.packages ?? 0);
    if (total > 0) {
      setLocalError(`Ce type est utilisé par ${usage?.categories ?? 0} catégorie(s), ${usage?.services ?? 0} prestation(s) et ${usage?.packages ?? 0} forfait(s). Réaffectez-les avant suppression.`);
      return;
    }
    onSaveServiceTypes(
      serviceTypes.filter((t) => t.id !== item.id).map((t, idx) => ({ ...t, sortOrder: idx })),
      `Type « ${item.name} » supprimé.`
    );
  };

  const restoreDefaultTypes = () => {
    setLocalError('');
    const defaults = getDefaultServiceTypes();
    const existingIds = new Set(serviceTypes.map((t) => t.id));
    const merged = serviceTypes.map((t) => (t.isCustom ? t : { ...t, enabled: true }));
    for (const def of defaults) {
      if (!existingIds.has(def.id)) merged.push({ ...def, sortOrder: merged.length });
    }
    onSaveServiceTypes(
      merged.map((t, idx) => ({ ...t, sortOrder: idx })),
      'Types de prestations par défaut restaurés.'
    );
  };

  /* ---------------- Service Category Handlers ---------------- */
  const openCreateCategory = () => {
    setLocalError('');
    setEditingCategoryId(null);
    const firstType = serviceTypes.find((t) => t.enabled) ?? serviceTypes[0];
    setCategoryDraft({
      id: '',
      name: '',
      description: '',
      color: firstType?.color ?? 'sky',
      serviceTypeId: firstType?.id,
      enabled: true,
      sortOrder: serviceCategories.length,
      isCustom: true,
    });
    setCreatingCategory(true);
  };

  const openEditCategory = (item: ServiceCategoryDefinition) => {
    setLocalError('');
    setCreatingCategory(false);
    setEditingCategoryId(item.id);
    setCategoryDraft({ ...item });
  };

  const submitCategory = (event: FormEvent) => {
    event.preventDefault();
    setLocalError('');
    const name = categoryDraft.name.trim();
    const isNew = creatingCategory;
    let id = isNew ? slugifyTaxonomyId(name, 'cat') : editingCategoryId!;
    if (isNew) {
      let candidateId = id;
      let suffix = 2;
      while (serviceCategories.some((c) => c.id === candidateId)) candidateId = `${id}_${suffix++}`;
      id = candidateId;
    }
    const candidate: ServiceCategoryDefinition = {
      ...categoryDraft,
      id,
      name,
      description: categoryDraft.description?.trim() || '',
      serviceTypeId: categoryDraft.serviceTypeId || undefined,
      sortOrder: isNew ? serviceCategories.length : categoryDraft.sortOrder,
    };
    const parsed = serviceCategoryDefinitionSchema.safeParse(candidate);
    if (!parsed.success) {
      setLocalError(parsed.error.issues[0]?.message ?? 'Catégorie de prestation invalide.');
      return;
    }
    if (
      serviceCategories.some(
        (c) => c.id !== id && c.name.trim().toLocaleLowerCase('fr-FR') === name.toLocaleLowerCase('fr-FR')
      )
    ) {
      setLocalError('Une catégorie de prestation porte déjà ce nom.');
      return;
    }
    const original = !isNew ? serviceCategories.find((c) => c.id === id) : undefined;
    const rename =
      original && original.name !== name
        ? { from: original.name, to: name }
        : undefined;
    const next = isNew
      ? [...serviceCategories, candidate]
      : serviceCategories.map((c) => (c.id === id ? candidate : c));
    if (
      onSaveServiceCategories(next, {
        rename,
        message: isNew
          ? `Catégorie « ${name} » créée.`
          : rename
            ? `Catégorie renommée en « ${name} » (prestations mises à jour).`
            : `Catégorie « ${name} » mise à jour.`,
      })
    ) {
      setCreatingCategory(false);
      setEditingCategoryId(null);
    }
  };

  const deleteCategory = (item: ServiceCategoryDefinition) => {
    setLocalError('');
    const count = categoryUsage.get(item.name.trim().toLocaleLowerCase('fr-FR')) ?? 0;
    if (count > 0) {
      setLocalError(`Impossible de supprimer « ${item.name} » : ${count} prestation(s)/formule(s) y sont rattachées. Réaffectez-les d’abord.`);
      return;
    }
    onSaveServiceCategories(
      serviceCategories.filter((c) => c.id !== item.id).map((c, idx) => ({ ...c, sortOrder: idx })),
      { message: `Catégorie « ${item.name} » supprimée.` }
    );
  };

  const SUB_TABS: Array<{ id: SubTab; label: string; count: string; icon: typeof Car }> = [
    {
      id: 'vehicles',
      label: 'Catégories de véhicules',
      count: `${enabledVehicleCount}/${vehicleCategories.length}`,
      icon: Car,
    },
    {
      id: 'types',
      label: 'Types de prestations',
      count: `${serviceTypes.filter((t) => t.enabled).length}/${serviceTypes.length}`,
      icon: Layers,
    },
    {
      id: 'categories',
      label: 'Catégories de prestations',
      count: `${serviceCategories.filter((c) => c.enabled).length}/${serviceCategories.length}`,
      icon: FolderKanban,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Quick station presets */}
      {canManage && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-slate-900">
                <Sparkles className="h-4 w-4 text-sky-600" />
                Profils rapides de station
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Activez en un clic les véhicules et types de services correspondant à votre activité, puis ajustez librement ci-dessous.
              </p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {STATION_TAXONOMY_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyPreset(preset)}
                className="flex flex-col items-start rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left transition-colors hover:border-sky-400 hover:bg-sky-50/60"
              >
                <span className="text-xs font-bold text-slate-900">{preset.name}</span>
                <span className="mt-0.5 text-[0.6875rem] leading-snug text-slate-500">{preset.description}</span>
                <span className="mt-2 text-[0.625rem] font-semibold text-sky-700">
                  {preset.enabledVehicleIds.length} véhicules · {preset.enabledServiceTypeIds.length} types
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs">
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => { setSubTab(tab.id); setLocalError(''); }}
              className={`inline-flex flex-1 min-w-[180px] items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold transition-colors ${
                active ? 'bg-sky-700 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[0.625rem] font-bold ${
                  active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {localError && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
          {localError}
        </p>
      )}

      {/* -------------------- 1. VEHICLE CATEGORIES -------------------- */}
      {subTab === 'vehicles' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">Catégories de véhicules de la station</h3>
              <p className="text-xs text-slate-500">
                Personnalisez les libellés, l’ordre d’affichage, les coefficients indicatifs ou ajoutez vos propres formats (Tricycle, Van VIP, Fourgonnette…).
              </p>
            </div>
            {canManage && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={restoreDefaultVehicles}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Réactiver défauts
                </button>
                <button
                  type="button"
                  onClick={openCreateVehicle}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-800"
                >
                  <Plus className="h-4 w-4" />
                  Ajouter un véhicule
                </button>
              </div>
            )}
          </div>

          {(creatingVehicle || editingVehicleId) && canManage && (
            <form onSubmit={submitVehicle} className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-sm font-bold text-slate-900">
                  {creatingVehicle ? 'Nouvelle catégorie de véhicule' : `Modifier : ${vehicleDraft.label}`}
                </h4>
                <button
                  type="button"
                  aria-label="Fermer"
                  onClick={() => { setCreatingVehicle(false); setEditingVehicleId(null); }}
                  className="rounded-lg p-1 text-slate-500 hover:bg-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-xs font-semibold text-slate-700">
                  Libellé complet *
                  <input
                    required
                    maxLength={60}
                    value={vehicleDraft.label}
                    onChange={(event) => {
                      const val = event.target.value;
                      setVehicleDraft((prev) => ({
                        ...prev,
                        label: val,
                        shortLabel: prev.shortLabel || val.slice(0, 14),
                      }));
                    }}
                    placeholder="Ex. Tricycle / Moto-taxi"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-normal"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Libellé court (tableaux) *
                  <input
                    required
                    maxLength={24}
                    value={vehicleDraft.shortLabel}
                    onChange={(event) => setVehicleDraft({ ...vehicleDraft, shortLabel: event.target.value })}
                    placeholder="Ex. Tricycle"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-normal"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Gabarit de référence
                  <select
                    value={vehicleDraft.baseType ?? 'berline'}
                    onChange={(event) => setVehicleDraft({ ...vehicleDraft, baseType: event.target.value as BaseVehicleType })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-normal"
                  >
                    {BASE_VEHICLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Coefficient indicatif
                  <input
                    type="number"
                    min={0.1}
                    max={20}
                    step={0.05}
                    value={vehicleDraft.multiplier}
                    onChange={(event) => setVehicleDraft({ ...vehicleDraft, multiplier: Number(event.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs font-normal"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                  Description courte
                  <input
                    maxLength={240}
                    value={vehicleDraft.description}
                    onChange={(event) => setVehicleDraft({ ...vehicleDraft, description: event.target.value })}
                    placeholder="Ex. Gbaka, triporteurs, véhicules légers de livraison…"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-normal"
                  />
                </label>
                {creatingVehicle && (
                  <label className="text-xs font-semibold text-slate-700">
                    Identifiant technique (auto)
                    <input
                      maxLength={40}
                      value={vehicleDraft.id}
                      onChange={(event) => setVehicleDraft({ ...vehicleDraft, id: event.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') })}
                      placeholder={vehicleDraft.label ? slugifyTaxonomyId(vehicleDraft.label, 'veh') : 'auto'}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs font-normal"
                    />
                  </label>
                )}
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-slate-700">Couleur d’identification</p>
                  <ColorSwatches
                    value={vehicleDraft.color ?? 'sky'}
                    onChange={(color) => setVehicleDraft({ ...vehicleDraft, color })}
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sky-200/70 pt-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={vehicleDraft.enabled !== false}
                    onChange={(event) => setVehicleDraft({ ...vehicleDraft, enabled: event.target.checked })}
                  />
                  Visible à la création de ticket et dans les grilles
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => { setCreatingVehicle(false); setEditingVehicleId(null); }}
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
                  >
                    Annuler
                  </button>
                  <button type="submit" className="rounded-lg bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800">
                    Enregistrer
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white shadow-xs">
            {vehicleCategories.map((item, index) => {
              const colorStyle = getTaxonomyColorStyle(item.color);
              const enabled = item.enabled !== false;
              const usage = vehicleUsage.get(item.id) ?? 0;
              return (
                <div
                  key={item.id}
                  className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 ${
                    enabled ? 'bg-white' : 'bg-slate-50/70 opacity-75'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span className={`mt-1 h-3 w-3 shrink-0 rounded-full ${colorStyle.dot}`} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900">{item.label}</span>
                        <span className={`rounded-md border px-1.5 py-0.5 text-[0.625rem] font-bold ${colorStyle.badge}`}>
                          {item.shortLabel}
                        </span>
                        <span className="font-mono text-[0.625rem] text-slate-400">×{item.multiplier.toFixed(2)}</span>
                        {item.isCustom && (
                          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[0.625rem] font-bold text-indigo-700">
                            Perso
                          </span>
                        )}
                        {!enabled && (
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[0.625rem] font-bold text-slate-600">
                            Masquée
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {item.description || 'Aucune description'}
                        {' · '}
                        <span className="text-slate-400">{usage} offre(s) compatible(s)</span>
                      </p>
                    </div>
                  </div>
                  {canManage && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={index === 0}
                        aria-label={`Monter ${item.label}`}
                        onClick={() => onSaveVehicleCategories(moveItem(vehicleCategories, index, -1), 'Ordre mis à jour.')}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={index === vehicleCategories.length - 1}
                        aria-label={`Descendre ${item.label}`}
                        onClick={() => onSaveVehicleCategories(moveItem(vehicleCategories, index, 1), 'Ordre mis à jour.')}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleVehicle(item)}
                        className={`rounded-lg border px-2.5 py-1.5 text-[0.6875rem] font-bold transition-colors ${
                          enabled
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {enabled ? 'Active' : 'Activer'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Modifier ${item.label}`}
                        onClick={() => openEditVehicle(item)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-sky-50 hover:text-sky-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Dupliquer ${item.label}`}
                        onClick={() => duplicateVehicle(item)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      {item.isCustom && (
                        <button
                          type="button"
                          aria-label={`Supprimer ${item.label}`}
                          onClick={() => deleteVehicle(item)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {vehicleCategories.some((v) => v.isCustom) && (
            <p className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-[0.6875rem] text-amber-900">
              Les catégories personnalisées fonctionnent dans tout le catalogue, les tarifs et la prise de ticket. Si vous utilisez la synchronisation serveur, vérifiez que la contrainte SQL <span className="font-mono">wash_tickets_vehicle_type_check</span> autorise les nouveaux identifiants.
            </p>
          )}
        </section>
      )}

      {/* -------------------- 2. SERVICE TYPES -------------------- */}
      {subTab === 'types' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">Types de prestations proposés</h3>
              <p className="text-xs text-slate-500">
                Structurez vos métiers (lavage express, complet, detailing, pressing textile, mécanique légère, service à domicile…). Chaque type définit un mode de tarif et une durée par défaut.
              </p>
            </div>
            {canManage && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={restoreDefaultTypes}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restaurer défauts
                </button>
                <button
                  type="button"
                  onClick={openCreateType}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-800"
                >
                  <Plus className="h-4 w-4" />
                  Ajouter un type
                </button>
              </div>
            )}
          </div>

          {(creatingType || editingTypeId) && canManage && (
            <form onSubmit={submitType} className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-sm font-bold text-slate-900">
                  {creatingType ? 'Nouveau type de prestation' : `Modifier : ${typeDraft.name}`}
                </h4>
                <button
                  type="button"
                  aria-label="Fermer"
                  onClick={() => { setCreatingType(false); setEditingTypeId(null); }}
                  className="rounded-lg p-1 text-slate-500 hover:bg-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-xs font-semibold text-slate-700">
                  Nom du type *
                  <input
                    required
                    maxLength={60}
                    value={typeDraft.name}
                    onChange={(event) => setTypeDraft({ ...typeDraft, name: event.target.value })}
                    placeholder="Ex. Vidange rapide, Climatisation…"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-normal"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Tarification par défaut
                  <select
                    value={typeDraft.defaultPricingMode}
                    onChange={(event) => setTypeDraft({ ...typeDraft, defaultPricingMode: event.target.value as ServicePricingMode })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-normal"
                  >
                    {(Object.keys(PRICING_MODE_LABELS) as ServicePricingMode[]).map((mode) => (
                      <option key={mode} value={mode}>{PRICING_MODE_LABELS[mode]}</option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Durée par défaut (min)
                  <input
                    type="number"
                    min={5}
                    max={1440}
                    value={typeDraft.defaultEstimatedMinutes}
                    onChange={(event) => setTypeDraft({ ...typeDraft, defaultEstimatedMinutes: Number(event.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs font-normal"
                  />
                </label>
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-slate-700">Couleur du badge</p>
                  <ColorSwatches value={typeDraft.color} onChange={(color) => setTypeDraft({ ...typeDraft, color })} />
                </div>
                <label className="text-xs font-semibold text-slate-700 sm:col-span-2 lg:col-span-4">
                  Description
                  <input
                    maxLength={240}
                    value={typeDraft.description ?? ''}
                    onChange={(event) => setTypeDraft({ ...typeDraft, description: event.target.value })}
                    placeholder="Décrivez le périmètre de ce type de prestation"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-normal"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sky-200/70 pt-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={typeDraft.enabled}
                    onChange={(event) => setTypeDraft({ ...typeDraft, enabled: event.target.checked })}
                  />
                  Type actif pour la station
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => { setCreatingType(false); setEditingTypeId(null); }}
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
                  >
                    Annuler
                  </button>
                  <button type="submit" className="rounded-lg bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800">
                    Enregistrer
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            {serviceTypes.map((item, index) => {
              const style = getTaxonomyColorStyle(item.color);
              const usage = typeUsage.get(item.id) ?? { categories: 0, services: 0, packages: 0 };
              const totalUsage = usage.categories + usage.services + usage.packages;
              return (
                <article
                  key={item.id}
                  className={`flex flex-col justify-between rounded-2xl border p-4 shadow-xs ${
                    item.enabled ? `bg-white ${style.border}` : 'border-slate-200 bg-slate-50/70 opacity-75'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[0.6875rem] font-bold ${style.badge}`}>
                            <span className={`h-2 w-2 rounded-full ${style.dot}`} />
                            {item.name}
                          </span>
                          {item.isCustom && (
                            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[0.625rem] font-bold text-indigo-700">
                              Perso
                            </span>
                          )}
                        </div>
                        {item.description && (
                          <p className="mt-2 text-xs text-slate-600">{item.description}</p>
                        )}
                      </div>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[0.625rem] font-bold ${item.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                        {item.enabled ? 'Actif' : 'Inactif'}
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5 text-[0.6875rem] text-slate-600">
                      <span className="rounded-lg bg-slate-100 px-2 py-1 font-semibold">
                        Défaut : {PRICING_MODE_LABELS[item.defaultPricingMode]}
                      </span>
                      <span className="rounded-lg bg-slate-100 px-2 py-1 font-semibold">
                        ~{formatDuration(item.defaultEstimatedMinutes)}
                      </span>
                      <span className="rounded-lg bg-slate-100 px-2 py-1">
                        {usage.categories} cat. · {usage.services} prest. · {usage.packages} forf.
                      </span>
                    </div>
                  </div>
                  {canManage && (
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={index === 0}
                          aria-label={`Monter ${item.name}`}
                          onClick={() => onSaveServiceTypes(moveItem(serviceTypes, index, -1), 'Ordre des types mis à jour.')}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={index === serviceTypes.length - 1}
                          aria-label={`Descendre ${item.name}`}
                          onClick={() => onSaveServiceTypes(moveItem(serviceTypes, index, 1), 'Ordre des types mis à jour.')}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onSaveServiceTypes(
                              serviceTypes.map((t) => (t.id === item.id ? { ...t, enabled: !t.enabled } : t)),
                              item.enabled ? `Type « ${item.name} » désactivé.` : `Type « ${item.name} » activé.`
                            )
                          }
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[0.6875rem] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {item.enabled ? 'Désactiver' : 'Activer'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Modifier ${item.name}`}
                          onClick={() => openEditType(item)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-sky-50 hover:text-sky-700"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Dupliquer ${item.name}`}
                          onClick={() => duplicateType(item)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={totalUsage > 0}
                          title={totalUsage > 0 ? 'Réaffectez les catégories/prestations avant de supprimer.' : 'Supprimer'}
                          aria-label={`Supprimer ${item.name}`}
                          onClick={() => deleteType(item)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* -------------------- 3. SERVICE CATEGORIES -------------------- */}
      {subTab === 'categories' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">Catégories de prestations</h3>
              <p className="text-xs text-slate-500">
                Organisez vos prestations avec des couleurs, une description et un type par défaut. Le renommage se propage automatiquement à vos prestations et formules.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={categoryTypeFilter}
                onChange={(event) => setCategoryTypeFilter(event.target.value)}
                aria-label="Filtrer les catégories par type"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-sky-600"
              >
                <option value="all">Tous les types</option>
                {serviceTypes.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
                <option value="none">Sans type associé</option>
              </select>
              {canManage && (
                <button
                  type="button"
                  onClick={openCreateCategory}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-800"
                >
                  <Plus className="h-4 w-4" />
                  Ajouter une catégorie
                </button>
              )}
            </div>
          </div>

          {(creatingCategory || editingCategoryId) && canManage && (
            <form onSubmit={submitCategory} className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-sm font-bold text-slate-900">
                  {creatingCategory ? 'Nouvelle catégorie de prestation' : `Modifier : ${categoryDraft.name}`}
                </h4>
                <button
                  type="button"
                  aria-label="Fermer"
                  onClick={() => { setCreatingCategory(false); setEditingCategoryId(null); }}
                  className="rounded-lg p-1 text-slate-500 hover:bg-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="text-xs font-semibold text-slate-700">
                  Nom de la catégorie *
                  <input
                    required
                    maxLength={60}
                    value={categoryDraft.name}
                    onChange={(event) => setCategoryDraft({ ...categoryDraft, name: event.target.value })}
                    placeholder="Ex. Soins cuir VIP, Lavage express…"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-normal"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Type de prestation associé
                  <select
                    value={categoryDraft.serviceTypeId ?? ''}
                    onChange={(event) => {
                      const nextTypeId = event.target.value || undefined;
                      const linked = nextTypeId ? serviceTypeById.get(nextTypeId) : undefined;
                      setCategoryDraft({
                        ...categoryDraft,
                        serviceTypeId: nextTypeId,
                        color: linked?.color ?? categoryDraft.color,
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-normal"
                  >
                    <option value="">Aucun type associé</option>
                    {serviceTypes.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}{t.enabled ? '' : ' (inactif)'}</option>
                    ))}
                  </select>
                </label>
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-slate-700">Couleur</p>
                  <ColorSwatches value={categoryDraft.color} onChange={(color) => setCategoryDraft({ ...categoryDraft, color })} />
                </div>
                <label className="text-xs font-semibold text-slate-700 sm:col-span-2 lg:col-span-3">
                  Description
                  <input
                    maxLength={240}
                    value={categoryDraft.description ?? ''}
                    onChange={(event) => setCategoryDraft({ ...categoryDraft, description: event.target.value })}
                    placeholder="Note d’organisation interne ou description visible dans le catalogue"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-normal"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sky-200/70 pt-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={categoryDraft.enabled}
                    onChange={(event) => setCategoryDraft({ ...categoryDraft, enabled: event.target.checked })}
                  />
                  Catégorie active
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => { setCreatingCategory(false); setEditingCategoryId(null); }}
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
                  >
                    Annuler
                  </button>
                  <button type="submit" className="rounded-lg bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800">
                    Enregistrer
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white shadow-xs">
            {filteredCategories.map((item) => {
              const globalIndex = serviceCategories.findIndex((c) => c.id === item.id);
              const style = getTaxonomyColorStyle(item.color);
              const linkedType = item.serviceTypeId ? serviceTypeById.get(item.serviceTypeId) : undefined;
              const linkedStyle = linkedType ? getTaxonomyColorStyle(linkedType.color) : undefined;
              const count = categoryUsage.get(item.name.trim().toLocaleLowerCase('fr-FR')) ?? 0;
              return (
                <div
                  key={item.id}
                  className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${
                    item.enabled ? 'bg-white' : 'bg-slate-50/70 opacity-75'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${style.dot}`} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900">{item.name}</span>
                        {linkedType && linkedStyle && (
                          <span className={`rounded-md border px-2 py-0.5 text-[0.625rem] font-bold ${linkedStyle.badge}`}>
                            {linkedType.name}
                          </span>
                        )}
                        <span className="text-[0.6875rem] text-slate-400">{count} élément(s)</span>
                        {item.isCustom && (
                          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[0.625rem] font-bold text-indigo-700">
                            Perso
                          </span>
                        )}
                        {!item.enabled && (
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[0.625rem] font-bold text-slate-600">
                            Masquée
                          </span>
                        )}
                      </div>
                      {item.description && <p className="mt-0.5 text-xs text-slate-500">{item.description}</p>}
                    </div>
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={globalIndex <= 0}
                        aria-label={`Monter ${item.name}`}
                        onClick={() => onSaveServiceCategories(moveItem(serviceCategories, globalIndex, -1), { message: 'Ordre des catégories mis à jour.' })}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={globalIndex === serviceCategories.length - 1}
                        aria-label={`Descendre ${item.name}`}
                        onClick={() => onSaveServiceCategories(moveItem(serviceCategories, globalIndex, 1), { message: 'Ordre des catégories mis à jour.' })}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSaveServiceCategories(
                            serviceCategories.map((c) => (c.id === item.id ? { ...c, enabled: !c.enabled } : c)),
                            { message: item.enabled ? `Catégorie « ${item.name} » masquée.` : `Catégorie « ${item.name} » activée.` }
                          )
                        }
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-[0.6875rem] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {item.enabled ? 'Masquer' : 'Activer'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Modifier ${item.name}`}
                        onClick={() => openEditCategory(item)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-sky-50 hover:text-sky-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={count > 0}
                        title={count > 0 ? 'Réaffectez les prestations avant suppression.' : 'Supprimer'}
                        aria-label={`Supprimer ${item.name}`}
                        onClick={() => deleteCategory(item)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {filteredCategories.length === 0 && (
              <p className="px-4 py-8 text-center text-xs text-slate-500">
                Aucune catégorie ne correspond à ce filtre.
              </p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
