import { useMemo, useState, type FormEvent } from 'react';
import { Archive, Copy, Pencil, Plus, Power, Search, Trash2, Wrench, X } from 'lucide-react';
import { VEHICLE_CATEGORIES } from '../../constants';
import type {
  ServiceCategoryDefinition,
  ServiceDefinition,
  ServicePricingMode,
  ServiceTier,
  ServiceTypeDefinition,
  StationEquipment,
  VehicleCategoryDefinition,
  VehicleType,
} from '../../types';
import { formatDuration, formatFCFA, generateId } from '../../utils/format';
import { getDefaultServiceTypes, getTaxonomyColorStyle, inferServiceTypeIdFromCategory } from '../../lib/serviceCatalog';
import { checkEquipmentAvailability, getServiceCompatibilityStatus } from '../../lib/pricingEngine';
import { serviceDefinitionSchema } from '../../lib/validation/schemas';

type ServiceStatusFilter = 'all' | 'active' | 'inactive' | 'on_quote' | 'blocked';

const PRICING_MODE_LABELS: Record<ServicePricingMode, string> = {
  fixed: 'Prix fixe',
  by_vehicle: 'Par véhicule',
  by_quantity: 'Par quantité',
  on_quote: 'Sur devis',
};

const TIER_BADGES: Record<ServiceTier, { label: string; className: string }> = {
  standard: { label: 'Standard', className: 'bg-slate-100 text-slate-700' },
  premium: { label: 'Premium', className: 'bg-sky-100 text-sky-800' },
  prestige: { label: 'Prestige', className: 'bg-amber-100 text-amber-900' },
  custom: { label: 'Perso', className: 'bg-indigo-100 text-indigo-800' },
};

interface Props {
  services: ServiceDefinition[];
  categories: string[];
  serviceCategories?: ServiceCategoryDefinition[];
  serviceTypes?: ServiceTypeDefinition[];
  vehicleCategories?: VehicleCategoryDefinition[];
  equipments: StationEquipment[];
  usedInPackages: Set<string>;
  canManage: boolean;
  onSaveService: (service: ServiceDefinition, isNew: boolean) => boolean;
  onDuplicateService: (service: ServiceDefinition) => void;
  onToggleService: (serviceId: string) => void;
  onArchiveService: (serviceId: string) => void;
  onDeleteService: (service: ServiceDefinition) => void;
}

function emptyDraft(
  defaultCategory: string,
  vehicleCategories: VehicleCategoryDefinition[],
  serviceTypes: ServiceTypeDefinition[],
  serviceCategories: ServiceCategoryDefinition[]
): ServiceDefinition {
  const catMeta = serviceCategories.find((c) => c.name === defaultCategory);
  const resolvedTypeId = catMeta?.serviceTypeId ?? inferServiceTypeIdFromCategory(defaultCategory);
  const typeMeta = serviceTypes.find((t) => t.id === resolvedTypeId) ?? serviceTypes[0];
  const activeVehicleIds = vehicleCategories.map((v) => v.id);
  const basePrice = 2000;
  return {
    id: generateId('svc'),
    name: '',
    category: defaultCategory || 'Lavage extérieur',
    serviceTypeId: typeMeta?.id,
    description: '',
    instructions: '',
    compatibleVehicles: [...activeVehicleIds],
    compatibility: Object.fromEntries(activeVehicleIds.map((id) => [id, 'yes'])),
    recommendedTier: 'standard',
    estimatedMinutes: typeMeta?.defaultEstimatedMinutes ?? 20,
    pricingMode: typeMeta?.defaultPricingMode ?? 'by_vehicle',
    basePrice,
    vehiclePrices: Object.fromEntries(
      vehicleCategories.map((v) => [v.id, Math.max(0, Math.round((basePrice * v.multiplier) / 100) * 100)])
    ),
    requiredEquipmentIds: [],
    optionalEquipmentIds: [],
    enabled: true,
    archived: false,
    isAddon: true,
  };
}

export function ServicesListTab({
  services,
  categories,
  serviceCategories = [],
  serviceTypes: serviceTypesProp,
  vehicleCategories: vehicleCategoriesProp,
  equipments,
  usedInPackages,
  canManage,
  onSaveService,
  onDuplicateService,
  onToggleService,
  onArchiveService,
  onDeleteService,
}: Props) {
  const vehicleCategories = useMemo(
    () => (vehicleCategoriesProp && vehicleCategoriesProp.length > 0 ? vehicleCategoriesProp : VEHICLE_CATEGORIES),
    [vehicleCategoriesProp]
  );
  const serviceTypes = useMemo(
    () => (serviceTypesProp && serviceTypesProp.length > 0 ? serviceTypesProp : getDefaultServiceTypes()),
    [serviceTypesProp]
  );
  const serviceTypeById = useMemo(() => new Map(serviceTypes.map((t) => [t.id, t])), [serviceTypes]);
  const serviceCategoryByName = useMemo(
    () => new Map(serviceCategories.map((c) => [c.name.trim().toLocaleLowerCase('fr-FR'), c])),
    [serviceCategories]
  );

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<ServiceStatusFilter>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<{ service: ServiceDefinition; isNew: boolean } | null>(null);
  const [formError, setFormError] = useState('');

  const getEffectiveTypeId = (service: ServiceDefinition): string => {
    if (service.serviceTypeId) return service.serviceTypeId;
    const cat = serviceCategoryByName.get(service.category.trim().toLocaleLowerCase('fr-FR'));
    return cat?.serviceTypeId ?? inferServiceTypeIdFromCategory(service.category);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('fr-FR');
    return services.filter((service) => {
      if (!showArchived && service.archived) return false;
      if (categoryFilter !== 'all' && service.category !== categoryFilter) return false;
      if (typeFilter !== 'all') {
        const effTypeId = service.serviceTypeId
          ?? serviceCategoryByName.get(service.category.trim().toLocaleLowerCase('fr-FR'))?.serviceTypeId
          ?? inferServiceTypeIdFromCategory(service.category);
        if (effTypeId !== typeFilter) return false;
      }
      if (statusFilter !== 'all') {
        const eqCheck = checkEquipmentAvailability(service.requiredEquipmentIds, service.optionalEquipmentIds, equipments);
        if (statusFilter === 'active' && (service.archived || !service.enabled || !eqCheck.available)) return false;
        if (statusFilter === 'inactive' && (service.archived || service.enabled)) return false;
        if (statusFilter === 'on_quote' && service.pricingMode !== 'on_quote') return false;
        if (statusFilter === 'blocked' && (service.archived || eqCheck.available)) return false;
      }
      if (!q) return true;
      return `${service.name} ${service.category} ${service.description}`.toLocaleLowerCase('fr-FR').includes(q);
    });
  }, [services, query, categoryFilter, typeFilter, statusFilter, showArchived, equipments, serviceCategoryByName]);

  const submitForm = (event: FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    const candidate: ServiceDefinition = {
      ...editing.service,
      name: editing.service.name.trim(),
      category: editing.service.category.trim(),
      description: editing.service.description.trim(),
      instructions: editing.service.instructions?.trim() || undefined,
      unitLabel: editing.service.unitLabel?.trim() || undefined,
      basePrice: Math.max(0, Math.round(editing.service.basePrice || 0)),
      estimatedMinutes: Math.max(5, Math.min(1440, Math.round(editing.service.estimatedMinutes || 20))),
      vehiclePrices: Object.fromEntries(
        Object.entries(editing.service.vehiclePrices ?? {})
          .filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
          .map(([k, value]) => [k, Math.max(0, Math.round(value!))])
      ),
      optionalEquipmentIds: (editing.service.optionalEquipmentIds ?? []).filter(
        (id) => !editing.service.requiredEquipmentIds.includes(id)
      ),
      updatedAt: new Date().toISOString(),
    };
    const parsed = serviceDefinitionSchema.safeParse(candidate);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Prestation invalide.');
      return;
    }
    if (onSaveService(candidate, editing.isNew)) {
      setEditing(null);
      setFormError('');
    }
  };

  const toggleVehicle = (vehicleId: VehicleType) => {
    if (!editing) return;
    const currentStatus = getServiceCompatibilityStatus(editing.service, vehicleId);
    const isCurrentlyCompatible = currentStatus !== 'no' && editing.service.compatibleVehicles.includes(vehicleId);
    const nextVehicles = isCurrentlyCompatible
      ? editing.service.compatibleVehicles.filter((id) => id !== vehicleId)
      : [...new Set([...editing.service.compatibleVehicles, vehicleId])];
    const nextCompat = {
      ...(editing.service.compatibility ?? {}),
      [vehicleId]: isCurrentlyCompatible ? 'no' : 'yes',
    } as NonNullable<ServiceDefinition['compatibility']>;
    setEditing({
      ...editing,
      service: {
        ...editing.service,
        compatibleVehicles: nextVehicles,
        compatibility: nextCompat,
      },
    });
  };

  const toggleRequiredEquipment = (equipmentId: string) => {
    if (!editing) return;
    const exists = editing.service.requiredEquipmentIds.includes(equipmentId);
    const next = exists
      ? editing.service.requiredEquipmentIds.filter((id) => id !== equipmentId)
      : [...editing.service.requiredEquipmentIds, equipmentId];
    const nextOptional = (editing.service.optionalEquipmentIds ?? []).filter((id) => id !== equipmentId);
    setEditing({
      ...editing,
      service: { ...editing.service, requiredEquipmentIds: next, optionalEquipmentIds: nextOptional },
    });
  };

  const toggleOptionalEquipment = (equipmentId: string) => {
    if (!editing) return;
    if (editing.service.requiredEquipmentIds.includes(equipmentId)) return;
    const current = editing.service.optionalEquipmentIds ?? [];
    const next = current.includes(equipmentId)
      ? current.filter((id) => id !== equipmentId)
      : [...current, equipmentId];
    setEditing({ ...editing, service: { ...editing.service, optionalEquipmentIds: next } });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2 min-w-[260px]">
          <label className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Rechercher une prestation…"
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs outline-none focus:border-sky-600"
            />
          </label>
          <select
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
            aria-label="Filtrer par type de prestation"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-sky-600"
          >
            <option value="all">Tous les types</option>
            {serviceTypes.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
          </select>
          <select
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            aria-label="Filtrer par catégorie"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-sky-600"
          >
            <option value="all">Toutes les catégories</option>
            {categories.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
          </select>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as ServiceStatusFilter)}
            aria-label="Filtrer par statut"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-sky-600"
          >
            <option value="all">Tous les statuts</option>
            <option value="active">Actives</option>
            <option value="inactive">Désactivées</option>
            <option value="on_quote">Sur devis</option>
            <option value="blocked">Équip. indispo</option>
          </select>
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
            <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />
            Archivées
          </label>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => {
              setEditing({
                service: emptyDraft(categories[0] ?? 'Lavage extérieur', vehicleCategories, serviceTypes, serviceCategories),
                isNew: true,
              });
              setFormError('');
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800"
          >
            <Plus className="h-4 w-4" />
            Créer une prestation
          </button>
        )}
      </div>

      {editing && (
        <form onSubmit={submitForm} className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-slate-900">
              {editing.isNew ? 'Nouvelle prestation personnalisée' : `Modifier : ${editing.service.name}`}
            </h3>
            <button type="button" onClick={() => setEditing(null)} aria-label="Fermer" className="rounded-lg p-1 text-slate-500 hover:bg-white">
              <X className="h-4 w-4" />
            </button>
          </div>
          {formError && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{formError}</p>}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-xs font-semibold text-slate-700">
              Nom *
              <input
                required
                value={editing.service.name}
                onChange={(event) => setEditing({ ...editing, service: { ...editing.service, name: event.target.value } })}
                placeholder="Ex. Nettoyage approfondi intérieur VIP"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Type de prestation
              <select
                value={editing.service.serviceTypeId ?? getEffectiveTypeId(editing.service)}
                onChange={(event) => {
                  const nextTypeId = event.target.value;
                  const meta = serviceTypeById.get(nextTypeId);
                  setEditing({
                    ...editing,
                    service: {
                      ...editing.service,
                      serviceTypeId: nextTypeId,
                      ...(editing.isNew && meta
                        ? {
                            pricingMode: meta.defaultPricingMode,
                            estimatedMinutes: meta.defaultEstimatedMinutes,
                          }
                        : {}),
                    },
                  });
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                {serviceTypes.map((type) => (
                  <option key={type.id} value={type.id}>{type.name}{type.enabled ? '' : ' (inactif)'}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Catégorie *
              <input
                list="station-service-categories"
                required
                value={editing.service.category}
                onChange={(event) => {
                  const nextCat = event.target.value;
                  const catMeta = serviceCategoryByName.get(nextCat.trim().toLocaleLowerCase('fr-FR'));
                  setEditing({
                    ...editing,
                    service: {
                      ...editing.service,
                      category: nextCat,
                      ...(editing.isNew && catMeta?.serviceTypeId ? { serviceTypeId: catMeta.serviceTypeId } : {}),
                    },
                  });
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <datalist id="station-service-categories">
                {categories.map((cat) => <option key={cat} value={cat} />)}
              </datalist>
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Gamme conseillée
              <select
                value={editing.service.recommendedTier}
                onChange={(event) => setEditing({ ...editing, service: { ...editing.service, recommendedTier: event.target.value as ServiceTier } })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="standard">Standard</option>
                <option value="premium">Premium</option>
                <option value="prestige">Prestige</option>
                <option value="custom">Personnalisé</option>
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
              Description
              <input
                value={editing.service.description}
                onChange={(event) => setEditing({ ...editing, service: { ...editing.service, description: event.target.value } })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Durée estimée (min)
              <input
                type="number"
                min={5}
                max={1440}
                value={editing.service.estimatedMinutes}
                onChange={(event) => setEditing({ ...editing, service: { ...editing.service, estimatedMinutes: Number(event.target.value) } })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Mode de tarification
              <select
                value={editing.service.pricingMode}
                onChange={(event) => setEditing({ ...editing, service: { ...editing.service, pricingMode: event.target.value as ServicePricingMode } })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="fixed">Prix fixe</option>
                <option value="by_vehicle">Prix par véhicule</option>
                <option value="by_quantity">Prix par quantité</option>
                <option value="on_quote">Sur devis</option>
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700">
              {editing.service.pricingMode === 'by_quantity' ? 'Prix unitaire (FCFA)' : editing.service.pricingMode === 'on_quote' ? 'Estimation indicative (FCFA)' : 'Prix de base (FCFA)'}
              <input
                type="number"
                min={0}
                value={editing.service.basePrice}
                onChange={(event) => setEditing({ ...editing, service: { ...editing.service, basePrice: Number(event.target.value) } })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
              />
            </label>
            {editing.service.pricingMode === 'by_quantity' && (
              <label className="text-xs font-semibold text-slate-700">
                Unité facturée
                <input
                  value={editing.service.unitLabel ?? ''}
                  onChange={(event) => setEditing({ ...editing, service: { ...editing.service, unitLabel: event.target.value } })}
                  placeholder="Ex. siège, rangée, jante"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </label>
            )}
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-700">Véhicules compatibles</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {vehicleCategories.map((vehicle) => {
                const selected = getServiceCompatibilityStatus(editing.service, vehicle.id) !== 'no' && editing.service.compatibleVehicles.includes(vehicle.id);
                return (
                  <button
                    key={vehicle.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleVehicle(vehicle.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${selected ? 'border-sky-600 bg-sky-700 text-white' : 'border-slate-300 bg-white text-slate-600'}`}
                  >
                    {vehicle.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {editing.service.pricingMode === 'by_vehicle' && (
            <div>
              <p className="text-xs font-semibold text-slate-700">Tarifs par catégorie de véhicule (FCFA)</p>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {vehicleCategories.map((vehicle) => {
                  const compatible = getServiceCompatibilityStatus(editing.service, vehicle.id) !== 'no' && editing.service.compatibleVehicles.includes(vehicle.id);
                  return (
                    <label key={vehicle.id} className={`text-[0.6875rem] font-medium ${compatible ? 'text-slate-700' : 'text-slate-400'}`}>
                      {vehicle.shortLabel}
                      <input
                        type="number"
                        min={0}
                        disabled={!compatible}
                        value={editing.service.vehiclePrices?.[vehicle.id] ?? 0}
                        onChange={(event) => setEditing({
                          ...editing,
                          service: {
                            ...editing.service,
                            vehiclePrices: { ...editing.service.vehiclePrices, [vehicle.id]: Number(event.target.value) },
                          },
                        })}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs disabled:bg-slate-100"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <label className="block text-xs font-semibold text-slate-700">
            Consignes internes (laveurs / opérateurs)
            <input
              value={editing.service.instructions ?? ''}
              onChange={(event) => setEditing({ ...editing, service: { ...editing.service, instructions: event.target.value } })}
              placeholder="Ex. Masquer les badges fragiles avant polissage"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-normal"
            />
          </label>

          {equipments.length > 0 && (
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <p className="text-xs font-semibold text-slate-700">Équipements indispensables (bloquant si panne)</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {equipments.map((equipment) => {
                    const selected = editing.service.requiredEquipmentIds.includes(equipment.id);
                    return (
                      <button
                        key={equipment.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleRequiredEquipment(equipment.id)}
                        className={`rounded-lg border px-2.5 py-1 text-[0.6875rem] font-semibold ${selected ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-600'}`}
                      >
                        {equipment.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-700">Équipements recommandés (avertissement)</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {equipments.map((equipment) => {
                    const isRequired = editing.service.requiredEquipmentIds.includes(equipment.id);
                    const selected = !isRequired && (editing.service.optionalEquipmentIds ?? []).includes(equipment.id);
                    return (
                      <button
                        key={equipment.id}
                        type="button"
                        disabled={isRequired}
                        aria-pressed={selected}
                        onClick={() => toggleOptionalEquipment(equipment.id)}
                        className={`rounded-lg border px-2.5 py-1 text-[0.6875rem] font-semibold disabled:opacity-40 ${selected ? 'border-amber-600 bg-amber-100 text-amber-900' : 'border-slate-300 bg-white text-slate-600'}`}
                      >
                        {equipment.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-sky-200/70">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={editing.service.enabled}
                  onChange={(event) => setEditing({ ...editing, service: { ...editing.service, enabled: event.target.checked } })}
                />
                Prestation active
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(editing.service.isAddon)}
                  onChange={(event) => setEditing({ ...editing, service: { ...editing.service, isAddon: event.target.checked } })}
                />
                Proposable en option / à la carte
              </label>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700">Annuler</button>
              <button type="submit" className="rounded-lg bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800">Enregistrer</button>
            </div>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full min-w-[780px] text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-[0.6875rem] font-bold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-3">Prestation</th>
              <th className="px-3 py-3">Catégorie</th>
              <th className="px-3 py-3">Véhicules</th>
              <th className="px-3 py-3">Tarif</th>
              <th className="px-3 py-3">Durée</th>
              <th className="px-3 py-3">Statut</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((service) => {
              const eqCheck = checkEquipmentAvailability(service.requiredEquipmentIds, service.optionalEquipmentIds, equipments);
              const badge = TIER_BADGES[service.recommendedTier];
              const isReferenced = usedInPackages.has(service.id);
              const positiveVehiclePrices = service.compatibleVehicles
                .filter((v) => getServiceCompatibilityStatus(service, v) !== 'no')
                .map((v) => service.vehiclePrices?.[v])
                .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
              const minByVehicle = positiveVehiclePrices.length > 0
                ? Math.min(...positiveVehiclePrices)
                : service.basePrice > 0
                  ? service.basePrice
                  : null;
              const displayPrice = service.pricingMode === 'on_quote'
                ? 'Sur devis'
                : service.pricingMode === 'fixed'
                  ? (service.basePrice > 0 ? formatFCFA(service.basePrice) : 'À configurer')
                  : service.pricingMode === 'by_quantity'
                    ? (service.basePrice > 0 ? `${formatFCFA(service.basePrice)} / ${service.unitLabel || 'unité'}` : 'À configurer')
                    : (minByVehicle !== null ? `Dès ${formatFCFA(minByVehicle)}` : 'À configurer');
              return (
                <tr key={service.id} className={service.archived ? 'bg-slate-50/70 opacity-60' : 'hover:bg-slate-50/70'}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">{service.name}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[0.625rem] font-bold ${badge.className}`}>{badge.label}</span>
                    </div>
                    {service.description && <p className="mt-0.5 text-[0.6875rem] text-slate-500 line-clamp-1">{service.description}</p>}
                    {!eqCheck.available && (
                      <p className="mt-1 inline-flex items-center gap-1 text-[0.625rem] font-semibold text-rose-700">
                        <Wrench className="h-3 w-3" />Bloqué par : {eqCheck.blockedBy.map((e) => e.name).join(', ')}
                      </p>
                    )}
                    {eqCheck.available && eqCheck.warnings.length > 0 && (
                      <p className="mt-1 inline-flex items-center gap-1 text-[0.625rem] font-semibold text-amber-700">
                        <Wrench className="h-3 w-3" />Option indispo : {eqCheck.warnings.map((e) => e.name).join(', ')}
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-3 text-slate-600">
                    {(() => {
                      const catMeta = serviceCategoryByName.get(service.category.trim().toLocaleLowerCase('fr-FR'));
                      const typeMeta = serviceTypeById.get(getEffectiveTypeId(service));
                      const typeStyle = typeMeta ? getTaxonomyColorStyle(typeMeta.color) : undefined;
                      const catStyle = catMeta ? getTaxonomyColorStyle(catMeta.color) : undefined;
                      return (
                        <div className="space-y-1">
                          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                            {catStyle && <span className={`h-2 w-2 rounded-full ${catStyle.dot}`} />}
                            {service.category}
                          </span>
                          {typeMeta && typeStyle && (
                            <span className={`block w-fit rounded border px-1.5 py-0.5 text-[0.5625rem] font-bold ${typeStyle.badge}`}>
                              {typeMeta.name}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1 max-w-[180px]">
                      {vehicleCategories.filter((meta) => getServiceCompatibilityStatus(service, meta.id) !== 'no' && service.compatibleVehicles.includes(meta.id)).map((meta) => (
                        <span key={meta.id} className="rounded bg-slate-100 px-1.5 py-0.5 text-[0.625rem] font-medium text-slate-600">{meta.shortLabel}</span>
                      ))}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <p className={`font-mono font-bold ${displayPrice === 'À configurer' ? 'text-amber-700' : 'text-slate-900'}`}>{displayPrice}</p>
                    <p className="text-[0.625rem] text-slate-400">{PRICING_MODE_LABELS[service.pricingMode]}</p>
                  </td>
                  <td className="px-3 py-3 tabular-nums text-slate-600">{formatDuration(service.estimatedMinutes)}</td>
                  <td className="px-3 py-3">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[0.625rem] font-bold ${service.archived ? 'bg-slate-200 text-slate-600' : !eqCheck.available ? 'bg-rose-100 text-rose-800' : service.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                      {service.archived ? 'Archivée' : !eqCheck.available ? 'Équip. indispo' : service.enabled ? 'Active' : 'Désactivée'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {canManage && (
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing({
                              service: {
                                ...service,
                                compatibleVehicles: [...service.compatibleVehicles],
                                compatibility: service.compatibility ? { ...service.compatibility } : undefined,
                                vehiclePrices: { ...service.vehiclePrices },
                                requiredEquipmentIds: [...service.requiredEquipmentIds],
                                optionalEquipmentIds: service.optionalEquipmentIds ? [...service.optionalEquipmentIds] : [],
                              },
                              isNew: false,
                            });
                            setFormError('');
                          }}
                          aria-label={`Modifier ${service.name}`}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-sky-50 hover:text-sky-700"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" onClick={() => onDuplicateService(service)} aria-label={`Dupliquer ${service.name}`} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><Copy className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={() => onToggleService(service.id)} aria-label={`Activer ou désactiver ${service.name}`} className="rounded-lg p-1.5 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700"><Power className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={() => onArchiveService(service.id)} aria-label={`Archiver ${service.name}`} className="rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"><Archive className="h-3.5 w-3.5" /></button>
                        <button
                          type="button"
                          disabled={isReferenced}
                          title={isReferenced ? 'Retirez cette prestation des forfaits avant suppression.' : 'Supprimer'}
                          onClick={() => onDeleteService(service)}
                          aria-label={`Supprimer ${service.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-500">
                  Aucune prestation trouvée pour ce filtre.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
