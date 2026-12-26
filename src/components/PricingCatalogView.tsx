import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Grid,
  Layers,
  LayoutGrid,
  ListChecks,
  Lock,
  Plus,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  Wrench,
} from 'lucide-react';
import type {
  CompatibilityStatus,
  GlobalCatalogSnapshot,
  ManagerPermissions,
  ServiceCategoryDefinition,
  ServiceDefinition,
  ServicePackage,
  ServiceSupplement,
  ServiceTypeDefinition,
  Station,
  StationEquipment,
  StationFormulaPricing,
  StationPricing,
  VehicleCategoryDefinition,
  VehicleType,
} from '../types';
import { formatFCFA } from '../utils/format';
import { pricingFormulaSchema } from '../lib/validation/schemas';
import {
  cloneStationPricing,
  computeCatalogUpdates,
  ensureStationCatalog,
  getStationServiceCategories,
  getStationServiceTypes,
  getStationVehicleCategories,
  importGlobalEquipmentsToStation,
  importGlobalPackagesToStation,
  importGlobalServicesToStation,
  importGlobalSupplementsToStation,
  syncPricingCategories,
  type StationTaxonomyPreset,
} from '../lib/serviceCatalog';
import { fetchGlobalCatalog, loadGlobalCatalogLocal } from '../lib/globalCatalogStore';
import { getServiceCompatibilityStatus, toIntegerFcfa } from '../lib/pricingEngine';
import { EmptyState } from './QueryState';
import { useAlertDialog } from './ui/AlertDialogProvider';
import { ServicesOverviewTab } from './services/ServicesOverviewTab';
import { CatalogTaxonomyTab } from './services/CatalogTaxonomyTab';
import { ServicesListTab } from './services/ServicesListTab';
import { PackagesTab } from './services/PackagesTab';
import { PricingMatrixTab } from './services/PricingMatrixTab';
import {
  CompatibilityMatrixTab,
  EquipmentManagerTab,
  SupplementsManagerTab,
} from './services/CompatibilityAndEquipmentTab';

type HubTab =
  | 'overview'
  | 'taxonomy'
  | 'services'
  | 'packages'
  | 'matrix'
  | 'compatibility'
  | 'equipment'
  | 'supplements'
  | 'legacy';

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

function vehiclePricesFromBase(
  basePrice: number,
  vehicleCategories: VehicleCategoryDefinition[]
): StationFormulaPricing['vehiclePrices'] {
  return Object.fromEntries(
    vehicleCategories.map((vehicle) => [
      vehicle.id,
      Math.max(0, Math.round((basePrice * vehicle.multiplier) / 100) * 100),
    ])
  );
}

function emptyFormula(vehicleCategories: VehicleCategoryDefinition[]): StationFormulaPricing {
  const basePrice = 2000;
  return {
    formulaId: `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    category: 'Lavage',
    name: '',
    description: '',
    basePrice,
    estimatedMinutes: 30,
    enabled: true,
    vehiclePrices: vehiclePricesFromBase(basePrice, vehicleCategories),
  };
}

function validateLegacy(formulas: StationFormulaPricing[], categories: string[]): string {
  const categoryNames = new Set<string>();
  for (const category of categories) {
    const normalized = category.trim().toLocaleLowerCase();
    if (!normalized || category.trim().length > 60) {
      return 'Chaque catégorie doit contenir entre 1 et 60 caractères.';
    }
    if (categoryNames.has(normalized)) {
      return 'Les noms de catégories doivent être uniques.';
    }
    categoryNames.add(normalized);
  }
  const ids = new Set<string>();
  for (const formula of formulas) {
    if (!formula.formulaId.trim() || ids.has(formula.formulaId)) {
      return 'Chaque formule doit avoir un identifiant unique.';
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/.test(formula.formulaId)) {
      return 'L’identifiant de formule est invalide.';
    }
    ids.add(formula.formulaId);
    const validation = pricingFormulaSchema.safeParse(formula);
    if (!validation.success) {
      return validation.error.issues[0]?.message ?? `La formule ${formula.formulaId} est invalide.`;
    }
  }
  return '';
}

const HUB_TABS: Array<{ id: HubTab; label: string; icon: typeof LayoutGrid }> = [
  { id: 'overview', label: 'Vue d’ensemble', icon: LayoutGrid },
  { id: 'taxonomy', label: 'Catégories & types', icon: SlidersHorizontal },
  { id: 'services', label: 'Mes prestations', icon: ListChecks },
  { id: 'packages', label: 'Mes forfaits', icon: Layers },
  { id: 'matrix', label: 'Grille tarifaire', icon: Grid },
  { id: 'compatibility', label: 'Compatibilité', icon: ShieldCheck },
  { id: 'equipment', label: 'Équipements', icon: Wrench },
  { id: 'supplements', label: 'Suppléments', icon: Tag },
  { id: 'legacy', label: 'Formules & catégories', icon: Sparkles },
];

export function PricingCatalogView({ station, permissions, onUpdatePricing }: Props) {
  const { confirm } = useAlertDialog();
  const [globalCatalog, setGlobalCatalog] = useState<GlobalCatalogSnapshot>(() => loadGlobalCatalogLocal());
  const [activeTab, setActiveTab] = useState<HubTab>('overview');
  const [pricing, setPricing] = useState<StationPricing>(() => ensureStationCatalog(station, loadGlobalCatalogLocal()));
  const [creatingFormula, setCreatingFormula] = useState(false);
  const [categoryDraft, setCategoryDraft] = useState('');
  const [editingCategory, setEditingCategory] = useState<{ original: string; value: string } | null>(null);
  const [formulaDraft, setFormulaDraft] = useState<StationFormulaPricing>(() =>
    emptyFormula(getStationVehicleCategories(ensureStationCatalog(station, loadGlobalCatalogLocal())))
  );
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const canManage = permissions.canManagePricing;
  const stationPricingSignature = JSON.stringify(station.pricing ?? null);

  useEffect(() => {
    let active = true;
    void fetchGlobalCatalog().then((remote) => {
      if (active) setGlobalCatalog(remote);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setPricing(ensureStationCatalog(station, globalCatalog));
    setCreatingFormula(false);
    setCategoryDraft('');
    setEditingCategory(null);
    setDirty(false);
    setError('');
  }, [station.id, stationPricingSignature]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setMessage('');
  }, [station.id]);

  const allVehicleCategories = useMemo(
    () => getStationVehicleCategories(pricing, { includeDisabled: true }),
    [pricing]
  );
  const activeVehicleCategories = useMemo(
    () => allVehicleCategories.filter((v) => v.enabled !== false),
    [allVehicleCategories]
  );
  const allServiceTypes = useMemo(
    () => getStationServiceTypes(pricing, { includeDisabled: true }),
    [pricing]
  );
  const allServiceCategories = useMemo(
    () => getStationServiceCategories(pricing, { includeDisabled: true }),
    [pricing]
  );

  const categories = useMemo(
    () =>
      uniqueCategories([
        ...allServiceCategories.map((c) => c.name),
        ...(pricing.categories ?? []),
        ...(pricing.services ?? []).map((service) => service.category),
        ...pricing.formulas.map((formula) => formula.category || 'Autres'),
      ]),
    [allServiceCategories, pricing.categories, pricing.services, pricing.formulas]
  );

  const usedInPackages = useMemo(() => {
    const used = new Set<string>();
    for (const pkg of pricing.packages ?? []) {
      if (pkg.archived) continue;
      for (const serviceId of pkg.serviceIds) used.add(serviceId);
    }
    return used;
  }, [pricing.packages]);

  const catalogUpdates = useMemo(
    () => computeCatalogUpdates(pricing, globalCatalog),
    [pricing, globalCatalog]
  );

  const categoryListId = `service-categories-${station.id}`;

  const persist = (next: StationPricing, successMessage = 'Catalogue enregistré pour les nouveaux tickets.'): boolean => {
    const normalizedFormulas = next.formulas.map((formula) => ({
      ...formula,
      category: formula.category?.trim() || 'Autres',
      name: formula.name.trim(),
      description: formula.description.trim(),
      basePrice: toIntegerFcfa(formula.basePrice),
      estimatedMinutes: Math.max(5, Math.min(1440, Math.round(formula.estimatedMinutes))),
      vehiclePrices: Object.fromEntries(
        Object.entries(formula.vehiclePrices ?? {}).map(([key, value]) => [key, toIntegerFcfa(value)])
      ),
    }));
    const normalizedCategories = uniqueCategories([
      ...(next.categories ?? []),
      ...(next.services ?? []).map((service) => service.category),
      ...normalizedFormulas.map((formula) => formula.category),
    ]);
    const validationError = validateLegacy(normalizedFormulas, normalizedCategories);
    if (validationError) {
      setError(validationError);
      return false;
    }
    const normalized: StationPricing = syncPricingCategories({
      ...cloneStationPricing(next),
      schemaVersion: 2,
      formulas: normalizedFormulas,
      categories: normalizedCategories,
      updatedAt: new Date().toISOString(),
    });
    onUpdatePricing(normalized);
    setPricing(normalized);
    setDirty(false);
    setError('');
    setMessage(successMessage);
    return true;
  };

  /* -------------------- Global catalog non-destructive import -------------------- */
  const handleImportAllUpdates = () => {
    if (!canManage) return;
    let next = importGlobalServicesToStation(
      pricing,
      globalCatalog,
      [
        ...catalogUpdates.newServices.map((s) => s.id),
        ...catalogUpdates.updatedServices.map((u) => u.global.id),
      ],
      { preserveLocalPrices: true }
    );
    next = importGlobalPackagesToStation(
      next,
      globalCatalog,
      catalogUpdates.newPackages.map((p) => p.id)
    );
    next = importGlobalEquipmentsToStation(
      next,
      globalCatalog,
      catalogUpdates.newEquipments.map((eq) => eq.id)
    );
    next = importGlobalSupplementsToStation(
      next,
      globalCatalog,
      catalogUpdates.newSupplements.map((sup) => sup.id)
    );
    persist(
      next,
      `Catalogue global v${globalCatalog.version} importé sans écraser vos tarifs locaux.`
    );
  };

  /* -------------------- Taxonomy customization CRUD -------------------- */
  const handleSaveVehicleCategories = (next: VehicleCategoryDefinition[], successMessage = 'Catégories de véhicules mises à jour.'): boolean => {
    if (!canManage) return false;
    return persist(
      { ...pricing, vehicleCategories: next.map((item, idx) => ({ ...item, sortOrder: idx })) },
      successMessage
    );
  };

  const handleSaveServiceTypes = (next: ServiceTypeDefinition[], successMessage = 'Types de prestations mis à jour.'): boolean => {
    if (!canManage) return false;
    return persist(
      { ...pricing, serviceTypes: next.map((item, idx) => ({ ...item, sortOrder: idx })) },
      successMessage
    );
  };

  const handleSaveServiceCategories = (
    next: ServiceCategoryDefinition[],
    options?: { rename?: { from: string; to: string }; message?: string }
  ): boolean => {
    if (!canManage) return false;
    const rename = options?.rename;
    const nextServices = rename
      ? (pricing.services ?? []).map((service) =>
          service.category.trim().toLocaleLowerCase('fr-FR') === rename.from.trim().toLocaleLowerCase('fr-FR')
            ? { ...service, category: rename.to }
            : service
        )
      : pricing.services;
    const nextFormulas = rename
      ? pricing.formulas.map((formula) =>
          (formula.category?.trim() ?? '').toLocaleLowerCase('fr-FR') === rename.from.trim().toLocaleLowerCase('fr-FR')
            ? { ...formula, category: rename.to }
            : formula
        )
      : pricing.formulas;
    return persist(
      {
        ...pricing,
        serviceCategories: next.map((item, idx) => ({ ...item, sortOrder: idx })),
        categories: next.map((item) => item.name),
        services: nextServices,
        formulas: nextFormulas,
      },
      options?.message ?? 'Catégories de prestations mises à jour.'
    );
  };

  const handleApplyPreset = async (preset: StationTaxonomyPreset) => {
    if (!canManage) return;
    if (!await confirm({
      title: `Appliquer le profil « ${preset.name} » ?`,
      description: 'Les catégories de véhicules et types de prestations actifs seront ajustés selon ce profil. Vos tarifs, prestations et catégories personnalisées sont conservés.',
      confirmLabel: 'Appliquer le profil',
    })) return;
    const nextVehicleCategories = allVehicleCategories.map((item) =>
      item.isCustom
        ? item
        : { ...item, enabled: preset.enabledVehicleIds.includes(item.id as typeof preset.enabledVehicleIds[number]) }
    );
    const nextServiceTypes = allServiceTypes.map((item) =>
      item.isCustom
        ? item
        : { ...item, enabled: preset.enabledServiceTypeIds.includes(item.id) }
    );
    persist(
      { ...pricing, vehicleCategories: nextVehicleCategories, serviceTypes: nextServiceTypes },
      `Profil « ${preset.name} » appliqué. Vos tarifs personnalisés sont conservés.`
    );
  };

  /* -------------------- Services CRUD -------------------- */
  const handleSaveService = (service: ServiceDefinition, isNew: boolean): boolean => {
    if (!canManage) return false;
    const services = [...(pricing.services ?? [])];
    const nowIso = new Date().toISOString();
    const cleaned: ServiceDefinition = { ...service, updatedAt: nowIso };
    if (isNew) {
      services.unshift(cleaned);
    } else {
      const idx = services.findIndex((item) => item.id === cleaned.id);
      if (idx === -1) services.unshift(cleaned);
      else services[idx] = cleaned;
    }
    return persist({ ...pricing, services }, isNew ? 'Prestation ajoutée.' : 'Prestation mise à jour.');
  };

  const handleDuplicateService = (service: ServiceDefinition) => {
    if (!canManage) return;
    const copy: ServiceDefinition = {
      ...service,
      id: `svc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${service.name} (copie)`,
      sourceGlobalId: undefined,
      sourceVersion: undefined,
      vehiclePrices: { ...service.vehiclePrices },
      compatibleVehicles: [...service.compatibleVehicles],
      compatibility: service.compatibility ? { ...service.compatibility } : undefined,
      requiredEquipmentIds: [...service.requiredEquipmentIds],
      optionalEquipmentIds: service.optionalEquipmentIds ? [...service.optionalEquipmentIds] : undefined,
      archived: false,
      updatedAt: new Date().toISOString(),
    };
    persist(
      { ...pricing, services: [copy, ...(pricing.services ?? [])] },
      `Prestation « ${copy.name} » créée.`
    );
  };

  const handleToggleService = (serviceId: string) => {
    if (!canManage) return;
    const services = (pricing.services ?? []).map((item) =>
      item.id === serviceId ? { ...item, enabled: !item.enabled, updatedAt: new Date().toISOString() } : item
    );
    persist({ ...pricing, services }, 'Statut de la prestation mis à jour.');
  };

  const handleArchiveService = (serviceId: string) => {
    if (!canManage) return;
    const services = (pricing.services ?? []).map((item) =>
      item.id === serviceId
        ? { ...item, archived: !item.archived, enabled: item.archived ? true : false, updatedAt: new Date().toISOString() }
        : item
    );
    persist({ ...pricing, services }, 'Archivage de la prestation mis à jour.');
  };

  const handleDeleteService = async (service: ServiceDefinition) => {
    if (!canManage) return;
    if (usedInPackages.has(service.id)) {
      setError(`Impossible de supprimer « ${service.name} » : elle est incluse dans un forfait actif. Retirez-la d’abord du forfait ou archivez-la.`);
      return;
    }
    if (!await confirm({
      title: `Supprimer « ${service.name} » ?`,
      description: 'Les tickets déjà créés conservent leur historique et leur montant.',
      confirmLabel: 'Supprimer',
      variant: 'destructive',
    })) return;
    persist(
      { ...pricing, services: (pricing.services ?? []).filter((item) => item.id !== service.id) },
      'Prestation supprimée.'
    );
  };

  /* -------------------- Packages CRUD -------------------- */
  const handleSavePackage = (pkg: ServicePackage, isNew: boolean): boolean => {
    if (!canManage) return false;
    const packages = [...(pricing.packages ?? [])];
    const cleaned: ServicePackage = { ...pkg, updatedAt: new Date().toISOString() };
    if (isNew) {
      packages.push(cleaned);
    } else {
      const idx = packages.findIndex((item) => item.id === cleaned.id);
      if (idx === -1) packages.push(cleaned);
      else packages[idx] = cleaned;
    }
    return persist({ ...pricing, packages }, isNew ? 'Forfait créé.' : 'Forfait mis à jour.');
  };

  const handleTogglePackage = (pkgId: string) => {
    if (!canManage) return;
    const packages = (pricing.packages ?? []).map((pkg) =>
      pkg.id === pkgId ? { ...pkg, enabled: !pkg.enabled, updatedAt: new Date().toISOString() } : pkg
    );
    persist({ ...pricing, packages }, 'Statut du forfait mis à jour.');
  };

  const handleDeletePackage = async (pkg: ServicePackage) => {
    if (!canManage) return;
    if (!await confirm({
      title: `Supprimer le forfait « ${pkg.name} » ?`,
      description: 'Les tickets existants conservent leur snapshot de forfait et leur montant.',
      confirmLabel: 'Supprimer le forfait',
      variant: 'destructive',
    })) return;
    persist(
      { ...pricing, packages: (pricing.packages ?? []).filter((item) => item.id !== pkg.id) },
      'Forfait supprimé.'
    );
  };

  /* -------------------- Matrix & Compatibility live edits -------------------- */
  const handleUpdateServiceLocal = (serviceId: string, patch: Partial<ServiceDefinition>) => {
    if (!canManage) return;
    setPricing((previous) => ({
      ...previous,
      services: (previous.services ?? []).map((service) =>
        service.id === serviceId
          ? { ...service, ...patch, updatedAt: new Date().toISOString() }
          : service
      ),
    }));
    setDirty(true);
    setMessage('');
  };

  const handleCopyVehicleColumn = (from: VehicleType, to: VehicleType) => {
    if (!canManage || from === to) return;
    setPricing((previous) => ({
      ...previous,
      services: (previous.services ?? []).map((service) => {
        if (service.pricingMode !== 'by_vehicle') return service;
        if (getServiceCompatibilityStatus(service, to) === 'no') return service;
        const sourcePrice = service.vehiclePrices?.[from];
        if (typeof sourcePrice !== 'number' || !Number.isFinite(sourcePrice)) return service;
        return {
          ...service,
          vehiclePrices: { ...service.vehiclePrices, [to]: toIntegerFcfa(sourcePrice) },
        };
      }),
    }));
    setDirty(true);
    setMessage(`Tarifs copiés de ${from} vers ${to}. Pensez à enregistrer.`);
  };

  const handleApplyBulkToService = (serviceId: string, amount: number) => {
    if (!canManage) return;
    setPricing((previous) => ({
      ...previous,
      services: (previous.services ?? []).map((service) => {
        if (service.id !== serviceId) return service;
        if (service.pricingMode === 'fixed' || service.pricingMode === 'by_quantity') {
          return { ...service, basePrice: amount };
        }
        const vehiclePrices = { ...service.vehiclePrices };
        for (const v of activeVehicleCategories) {
          if (getServiceCompatibilityStatus(service, v.id) !== 'no') vehiclePrices[v.id] = amount;
        }
        return { ...service, basePrice: amount, vehiclePrices };
      }),
    }));
    setDirty(true);
    setMessage('');
  };

  const handleResetServicePrice = (serviceId: string) => {
    if (!canManage) return;
    const local = (pricing.services ?? []).find((item) => item.id === serviceId);
    if (!local) return;
    const source = globalCatalog.services.find((item) => item.id === (local.sourceGlobalId ?? local.id));
    if (!source) {
      setError('Aucun tarif global de référence pour cette prestation personnalisée.');
      return;
    }
    setPricing((previous) => ({
      ...previous,
      services: (previous.services ?? []).map((service) =>
        service.id === serviceId
          ? {
              ...service,
              pricingMode: source.pricingMode,
              basePrice: source.basePrice,
              vehiclePrices: { ...source.vehiclePrices },
              estimatedMinutes: source.estimatedMinutes,
            }
          : service
      ),
    }));
    setDirty(true);
    setMessage(`Tarifs réinitialisés pour « ${local.name} ». Pensez à enregistrer.`);
  };

  const handleSetCompatibility = (serviceId: string, vehicleType: VehicleType, status: CompatibilityStatus) => {
    if (!canManage) return;
    setPricing((previous) => ({
      ...previous,
      services: (previous.services ?? []).map((service) => {
        if (service.id !== serviceId) return service;
        const nextCompat = { ...(service.compatibility ?? {}) };
        nextCompat[vehicleType] = status;
        const compatibleVehicles = status === 'no'
          ? service.compatibleVehicles.filter((v) => v !== vehicleType)
          : service.compatibleVehicles.includes(vehicleType)
            ? service.compatibleVehicles
            : [...service.compatibleVehicles, vehicleType];
        return {
          ...service,
          compatibility: nextCompat,
          compatibleVehicles,
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
    setDirty(true);
    setMessage('');
  };

  /* -------------------- Equipment & Supplements CRUD -------------------- */
  const handleSaveEquipment = (equipment: StationEquipment, isNew: boolean) => {
    if (!canManage) return;
    const cleaned: StationEquipment = { ...equipment, updatedAt: new Date().toISOString() };
    const equipments = [...(pricing.equipments ?? [])];
    if (isNew) {
      equipments.push(cleaned);
    } else {
      const idx = equipments.findIndex((item) => item.id === cleaned.id);
      if (idx === -1) equipments.push(cleaned);
      else equipments[idx] = cleaned;
    }
    persist({ ...pricing, equipments }, isNew ? 'Équipement ajouté.' : 'Équipement mis à jour.');
  };

  const handleDeleteEquipment = async (equipment: StationEquipment) => {
    if (!canManage) return;
    if (!await confirm({
      title: `Supprimer l’équipement « ${equipment.name} » ?`,
      description: 'Les prestations qui y faisaient référence seront automatiquement dissociées de cet équipement.',
      confirmLabel: 'Supprimer',
      variant: 'destructive',
    })) return;
    const cleanedServices = (pricing.services ?? []).map((service) => {
      const hasReq = service.requiredEquipmentIds.includes(equipment.id);
      const hasOpt = (service.optionalEquipmentIds ?? []).includes(equipment.id);
      if (!hasReq && !hasOpt) return service;
      return {
        ...service,
        requiredEquipmentIds: service.requiredEquipmentIds.filter((id) => id !== equipment.id),
        optionalEquipmentIds: (service.optionalEquipmentIds ?? []).filter((id) => id !== equipment.id),
        updatedAt: new Date().toISOString(),
      };
    });
    persist(
      {
        ...pricing,
        equipments: (pricing.equipments ?? []).filter((item) => item.id !== equipment.id),
        services: cleanedServices,
      },
      'Équipement supprimé.'
    );
  };

  const handleSaveSupplement = (supplement: ServiceSupplement, isNew: boolean) => {
    if (!canManage) return;
    const supplements = [...(pricing.supplements ?? [])];
    if (isNew) {
      supplements.push(supplement);
    } else {
      const idx = supplements.findIndex((item) => item.id === supplement.id);
      if (idx === -1) supplements.push(supplement);
      else supplements[idx] = supplement;
    }
    persist({ ...pricing, supplements }, isNew ? 'Supplément ajouté.' : 'Supplément mis à jour.');
  };

  const handleDeleteSupplement = async (supplement: ServiceSupplement) => {
    if (!canManage) return;
    if (!await confirm({
      title: `Supprimer le supplément « ${supplement.name} » ?`,
      description: 'Les tickets existants conservent leurs lignes déjà enregistrées.',
      confirmLabel: 'Supprimer',
      variant: 'destructive',
    })) return;
    persist(
      { ...pricing, supplements: (pricing.supplements ?? []).filter((item) => item.id !== supplement.id) },
      'Supplément supprimé.'
    );
  };

  /* -------------------- Legacy formulas & categories CRUD -------------------- */
  const updateLegacyFormula = (formulaId: string, patch: Partial<StationFormulaPricing>) => {
    setPricing((previous) => ({
      ...previous,
      formulas: previous.formulas.map((formula) =>
        formula.formulaId === formulaId ? { ...formula, ...patch } : formula
      ),
    }));
    setDirty(true);
    setMessage('');
  };

  const createFormula = (event: FormEvent) => {
    event.preventDefault();
    if (!formulaDraft.name.trim()) {
      setError('Renseignez le nom de la nouvelle formule.');
      return;
    }
    if (pricing.formulas.some((formula) => formula.formulaId === formulaDraft.formulaId)) {
      setError('Cet identifiant de formule existe déjà.');
      return;
    }
    const next = { ...pricing, formulas: [...pricing.formulas, formulaDraft] };
    if (persist(next, 'Formule enregistrée pour les nouveaux tickets.')) {
      setFormulaDraft(emptyFormula(activeVehicleCategories));
      setCreatingFormula(false);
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
    if (persist({ ...pricing, categories: [...categories, name] }, 'Catégorie ajoutée.')) {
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
    if (
      categories.some(
        (category) =>
          category.toLocaleLowerCase() === name.toLocaleLowerCase() &&
          category.toLocaleLowerCase() !== editingCategory.original.toLocaleLowerCase()
      )
    ) {
      setError('Une catégorie portant ce nom existe déjà.');
      return;
    }
    const next: StationPricing = {
      ...pricing,
      categories: categories.map((category) => (category === editingCategory.original ? name : category)),
      formulas: pricing.formulas.map((formula) =>
        formula.category?.trim().toLocaleLowerCase() === editingCategory.original.toLocaleLowerCase()
          ? { ...formula, category: name }
          : formula
      ),
      services: (pricing.services ?? []).map((service) =>
        service.category.trim().toLocaleLowerCase() === editingCategory.original.toLocaleLowerCase()
          ? { ...service, category: name }
          : service
      ),
    };
    if (persist(next, 'Catégorie renommée.')) setEditingCategory(null);
  };

  const removeCategory = async (category: string) => {
    if (!canManage) return;
    const usedByFormula = pricing.formulas.some(
      (formula) => formula.category?.trim().toLocaleLowerCase() === category.toLocaleLowerCase()
    );
    const usedByService = (pricing.services ?? []).some(
      (service) => service.category.trim().toLocaleLowerCase() === category.toLocaleLowerCase()
    );
    if (usedByFormula || usedByService) {
      setError('Réaffectez ou supprimez les prestations et formules de cette catégorie avant de la supprimer.');
      return;
    }
    if (!await confirm({
      title: `Supprimer la catégorie « ${category} » ?`,
      description: 'Cette catégorie vide sera supprimée du catalogue de services.',
      confirmLabel: 'Supprimer la catégorie',
      variant: 'destructive',
    })) return;
    persist(
      { ...pricing, categories: categories.filter((item) => item !== category) },
      'Catégorie supprimée.'
    );
  };

  const removeFormula = async (formula: StationFormulaPricing) => {
    if (!canManage) return;
    if (!await confirm({
      title: `Supprimer la formule « ${formula.name} » ?`,
      description: 'Les tickets existants garderont leur historique et leur prix.',
      confirmLabel: 'Supprimer la formule',
      variant: 'destructive',
    })) return;
    persist(
      { ...pricing, formulas: pricing.formulas.filter((item) => item.formulaId !== formula.formulaId) },
      'Formule supprimée.'
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900">Services & Prestations</h1>
          <p className="mt-1 text-sm text-slate-600">
            Catalogue {station.name} · {(pricing.services ?? []).filter((s) => !s.archived && s.enabled).length} prestation(s) active(s) · {(pricing.packages ?? []).filter((p) => !p.archived && p.enabled).length} forfait(s) · {activeVehicleCategories.length} catégories véhicules · {allServiceTypes.filter((t) => t.enabled).length} types
          </p>
        </div>
        {canManage && (dirty || activeTab === 'matrix' || activeTab === 'compatibility' || activeTab === 'legacy') && (
          <button
            type="button"
            onClick={() => persist(pricing)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-xs ${
              dirty ? 'bg-sky-700 hover:bg-sky-800' : 'bg-slate-900 hover:bg-slate-800'
            }`}
          >
            <Save className="h-4 w-4" />
            {dirty ? 'Enregistrer les modifications' : 'Enregistrer le catalogue'}
          </button>
        )}
      </div>

      {!canManage && (
        <p className="flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
          <Lock className="h-4 w-4" />
          Lecture seule : la permission de gestion des tarifs est requise.
        </p>
      )}
      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {message && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}
      {canManage && dirty && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <span className="font-semibold">
            Modifications non enregistrées dans la grille ou la matrice de compatibilité.
          </span>
          <button
            type="button"
            onClick={() => persist(pricing)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700"
          >
            <Save className="h-3.5 w-3.5" />
            Enregistrer maintenant
          </button>
        </div>
      )}

      {/* Navigation tabs */}
      <nav
        aria-label="Sections Services & Prestations"
        className="flex w-full min-w-0 max-w-full gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs"
      >
        {HUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => { setActiveTab(tab.id); setError(''); }}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                active ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
              {tab.id === 'overview' && catalogUpdates.hasUpdates && (
                <span className="h-2 w-2 rounded-full bg-sky-500" title="Mise à jour disponible" />
              )}
            </button>
          );
        })}
      </nav>

      {activeTab === 'overview' && (
        <ServicesOverviewTab
          pricing={pricing}
          globalCatalog={globalCatalog}
          updates={catalogUpdates}
          canManage={canManage}
          onImportAllUpdates={handleImportAllUpdates}
          onNavigateTab={(nextTab) => setActiveTab(nextTab)}
        />
      )}

      {activeTab === 'taxonomy' && (
        <CatalogTaxonomyTab
          vehicleCategories={allVehicleCategories}
          serviceTypes={allServiceTypes}
          serviceCategories={allServiceCategories}
          services={pricing.services ?? []}
          packages={pricing.packages ?? []}
          formulas={pricing.formulas}
          canManage={canManage}
          onSaveVehicleCategories={handleSaveVehicleCategories}
          onSaveServiceTypes={handleSaveServiceTypes}
          onSaveServiceCategories={handleSaveServiceCategories}
          onApplyPreset={(preset) => { void handleApplyPreset(preset); }}
        />
      )}

      {activeTab === 'services' && (
        <ServicesListTab
          services={pricing.services ?? []}
          categories={categories}
          serviceCategories={allServiceCategories}
          serviceTypes={allServiceTypes}
          vehicleCategories={activeVehicleCategories}
          equipments={pricing.equipments ?? []}
          usedInPackages={usedInPackages}
          canManage={canManage}
          onSaveService={handleSaveService}
          onDuplicateService={handleDuplicateService}
          onToggleService={handleToggleService}
          onArchiveService={handleArchiveService}
          onDeleteService={(service) => { void handleDeleteService(service); }}
        />
      )}

      {activeTab === 'packages' && (
        <PackagesTab
          packages={pricing.packages ?? []}
          services={pricing.services ?? []}
          equipments={pricing.equipments ?? []}
          vehicleCategories={activeVehicleCategories}
          serviceTypes={allServiceTypes}
          canManage={canManage}
          onSavePackage={handleSavePackage}
          onDeletePackage={(pkg) => { void handleDeletePackage(pkg); }}
          onTogglePackage={handleTogglePackage}
        />
      )}

      {activeTab === 'matrix' && (
        <PricingMatrixTab
          services={pricing.services ?? []}
          legacyFormulas={pricing.formulas}
          vehicleCategories={activeVehicleCategories}
          canManage={canManage}
          onUpdateService={handleUpdateServiceLocal}
          onUpdateLegacyFormula={updateLegacyFormula}
          onCopyVehicleColumn={handleCopyVehicleColumn}
          onApplyBulkToService={handleApplyBulkToService}
          onResetServicePrice={handleResetServicePrice}
        />
      )}

      {activeTab === 'compatibility' && (
        <CompatibilityMatrixTab
          services={pricing.services ?? []}
          vehicleCategories={activeVehicleCategories}
          canManage={canManage}
          onSetCompatibility={handleSetCompatibility}
        />
      )}

      {activeTab === 'equipment' && (
        <EquipmentManagerTab
          equipments={pricing.equipments ?? []}
          services={pricing.services ?? []}
          canManage={canManage}
          onSaveEquipment={handleSaveEquipment}
          onDeleteEquipment={(eq) => { void handleDeleteEquipment(eq); }}
        />
      )}

      {activeTab === 'supplements' && (
        <SupplementsManagerTab
          supplements={pricing.supplements ?? []}
          vehicleCategories={activeVehicleCategories}
          canManage={canManage}
          onSaveSupplement={handleSaveSupplement}
          onDeleteSupplement={(sup) => { void handleDeleteSupplement(sup); }}
        />
      )}

      {activeTab === 'legacy' && (
        <div className="space-y-6">
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">Catégories de services</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Créez et renommez vos catégories. Pour supprimer une catégorie, réaffectez d’abord ses prestations et formules.
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-[0.6875rem] font-bold text-slate-600">
                {categories.length} catégorie(s)
              </span>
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
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-bold text-white"
                >
                  <Plus className="h-4 w-4" />
                  Ajouter une catégorie
                </button>
              </form>
            )}
            {categories.length > 0 ? (
              <ul className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-100">
                {categories.map((category) => {
                  const usageCount =
                    pricing.formulas.filter((f) => f.category?.trim().toLocaleLowerCase() === category.toLocaleLowerCase()).length +
                    (pricing.services ?? []).filter((s) => s.category.trim().toLocaleLowerCase() === category.toLocaleLowerCase()).length;
                  const isEditing = editingCategory?.original === category;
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
                          <span className="text-[0.6875rem] text-slate-400">{usageCount} élément(s)</span>
                        </div>
                      )}
                      {!isEditing && canManage && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => { setEditingCategory({ original: category, value: category }); setError(''); }}
                            className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                          >
                            Renommer
                          </button>
                          <button
                            type="button"
                            disabled={usageCount > 0}
                            onClick={() => void removeCategory(category)}
                            aria-label={`Supprimer la catégorie ${category}`}
                            className="rounded-lg border border-rose-100 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Supprimer
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-4 rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">
                Aucune catégorie.
              </p>
            )}
          </section>

          <datalist id={categoryListId}>
            {categories.map((category) => <option key={category} value={category} />)}
          </datalist>

          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              {pricing.formulas.length} formule(s) historique(s) · les tickets existants conservent leur formule et leur prix.
            </p>
            {canManage && (
              <button
                type="button"
                onClick={() => { setCreatingFormula(true); setError(''); setMessage(''); }}
                className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-bold text-white"
              >
                <Plus className="h-4 w-4" />
                Nouvelle formule
              </button>
            )}
          </div>

          {creatingFormula && canManage && (
            <form onSubmit={createFormula} className="rounded-3xl border border-sky-200 bg-sky-50/60 p-5">
              <h2 className="font-display text-lg font-bold text-slate-900">Créer une formule personnalisée</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-700">
                  Catégorie
                  <input list={categoryListId} maxLength={60} required value={formulaDraft.category ?? ''} onChange={(event) => setFormulaDraft({ ...formulaDraft, category: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Prestation
                  <input required value={formulaDraft.name} onChange={(event) => setFormulaDraft({ ...formulaDraft, name: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm" placeholder="Ex. Lavage flotte" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Description
                  <input value={formulaDraft.description} onChange={(event) => setFormulaDraft({ ...formulaDraft, description: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Prix de base (berline)
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={formulaDraft.basePrice}
                    onChange={(event) => {
                      const basePrice = toIntegerFcfa(Number(event.target.value));
                      setFormulaDraft({ ...formulaDraft, basePrice, vehiclePrices: vehiclePricesFromBase(basePrice, activeVehicleCategories) });
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Durée estimée (minutes)
                  <input type="number" min="5" max="1440" required value={formulaDraft.estimatedMinutes} onChange={(event) => setFormulaDraft({ ...formulaDraft, estimatedMinutes: Number(event.target.value) })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm" />
                </label>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-6">
                {activeVehicleCategories.map((vehicle) => (
                  <label key={vehicle.id} className="text-[0.6875rem] font-semibold text-slate-600">
                    {vehicle.label}
                    <input
                      aria-label={`Nouvelle formule ${vehicle.label}`}
                      type="number"
                      min="0"
                      value={formulaDraft.vehiclePrices?.[vehicle.id] ?? 0}
                      onChange={(event) =>
                        setFormulaDraft({
                          ...formulaDraft,
                          vehiclePrices: { ...formulaDraft.vehiclePrices, [vehicle.id]: toIntegerFcfa(Number(event.target.value)) },
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 font-mono text-xs"
                    />
                  </label>
                ))}
              </div>
              <div className="mt-4 flex gap-2">
                <button type="submit" className="rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-bold text-white">Créer et enregistrer</button>
                <button type="button" onClick={() => setCreatingFormula(false)} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600">Annuler</button>
              </div>
            </form>
          )}

          <div className="space-y-4">
            {pricing.formulas.map((formula) => (
              <section key={formula.formulaId} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className={`mt-1 h-2.5 w-2.5 rounded-full ${formula.enabled ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-lg font-bold text-slate-900">{formula.name || 'Prestation sans nom'}</h2>
                        <span className="rounded-full bg-sky-50 px-2.5 py-1 text-[0.625rem] font-bold uppercase tracking-wide text-sky-800">{formula.category?.trim() || 'Autres'}</span>
                      </div>
                      <p className="mt-1 text-[0.6875rem] font-mono text-slate-400">{formula.formulaId}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                      <input type="checkbox" disabled={!canManage} checked={formula.enabled} onChange={(event) => updateLegacyFormula(formula.formulaId, { enabled: event.target.checked })} />
                      Active
                    </label>
                    <button type="button" disabled={!canManage} onClick={() => void removeFormula(formula)} aria-label={`Supprimer ${formula.name}`} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <fieldset disabled={!canManage} className="mt-4 space-y-4 disabled:opacity-70">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs font-semibold text-slate-600">Catégorie<input list={categoryListId} maxLength={60} value={formula.category ?? ''} onChange={(event) => updateLegacyFormula(formula.formulaId, { category: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" /></label>
                    <label className="text-xs font-semibold text-slate-600">Prestation<input value={formula.name} onChange={(event) => updateLegacyFormula(formula.formulaId, { name: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" /></label>
                    <label className="text-xs font-semibold text-slate-600">Description<input value={formula.description} onChange={(event) => updateLegacyFormula(formula.formulaId, { description: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" /></label>
                    <label className="text-xs font-semibold text-slate-600">Prix de base<input type="number" min="0" value={formula.basePrice} onChange={(event) => updateLegacyFormula(formula.formulaId, { basePrice: toIntegerFcfa(Number(event.target.value)) })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm" /></label>
                    <label className="text-xs font-semibold text-slate-600"><span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5" />Durée estimée</span><input type="number" min="5" max="1440" value={formula.estimatedMinutes} onChange={(event) => updateLegacyFormula(formula.formulaId, { estimatedMinutes: Number(event.target.value) })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" /></label>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                    {activeVehicleCategories.map((vehicle: { id: VehicleType; label: string }) => (
                      <label key={vehicle.id} className="text-[0.6875rem] text-slate-500">
                        {vehicle.label}
                        <input
                          aria-label={`${formula.name} ${vehicle.label}`}
                          type="number"
                          min="0"
                          value={formula.vehiclePrices?.[vehicle.id] ?? formula.basePrice}
                          onChange={(event) =>
                            updateLegacyFormula(formula.formulaId, {
                              vehiclePrices: { ...formula.vehiclePrices, [vehicle.id]: toIntegerFcfa(Number(event.target.value)) },
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 font-mono text-xs"
                        />
                        <span className="mt-1 block text-[0.625rem] text-slate-400">
                          {formatFCFA(formula.vehiclePrices?.[vehicle.id] ?? formula.basePrice)}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </section>
            ))}
            {pricing.formulas.length === 0 && (
              <EmptyState title="Aucune formule active" message="Créez une formule ou utilisez les forfaits Standard/Premium/Prestige." />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
