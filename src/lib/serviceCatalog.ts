import type {
  BaseVehicleType,
  CompatibilityStatus,
  GlobalCatalogSnapshot,
  ServiceCategoryDefinition,
  ServiceDefinition,
  ServicePackage,
  ServicePricingMode,
  ServiceSupplement,
  ServiceTier,
  ServiceTypeDefinition,
  Station,
  StationEquipment,
  StationFormulaPricing,
  StationPricing,
  VehicleCategoryDefinition,
  VehicleType,
} from '../types';
import { VEHICLE_CATEGORIES, WASH_FORMULAS } from '../constants';

export const GLOBAL_CATALOG_VERSION = 1;
export const GLOBAL_CATALOG_PUBLISHED_AT = '2026-12-22T00:00:00.000Z';

export const ALL_VEHICLE_TYPES: VehicleType[] = VEHICLE_CATEGORIES.map((category) => category.id);
export const FOUR_WHEEL_VEHICLES: VehicleType[] = ['berline', 'suv', 'pickup', 'minibus', 'truck'];
export const LIGHT_VEHICLES: VehicleType[] = ['berline', 'suv', 'pickup'];

export const GLOBAL_SERVICE_CATEGORIES: string[] = [
  'Lavage extérieur',
  'Nettoyage intérieur',
  'Jantes et pneumatiques',
  'Nettoyage moteur',
  'Nettoyage châssis',
  'Detailing automobile',
  'Rénovation esthétique',
  'Traitement et protection',
  'Services motos',
  'Services véhicules utilitaires',
  'Services poids lourds',
  'Services professionnels et flottes',
];

export interface TaxonomyColorStyle {
  key: string;
  label: string;
  badge: string;
  dot: string;
  border: string;
  swatch: string;
}

export const TAXONOMY_COLOR_PALETTE: TaxonomyColorStyle[] = [
  { key: 'sky', label: 'Bleu ciel', badge: 'bg-sky-50 text-sky-800 border-sky-200', dot: 'bg-sky-500', border: 'border-sky-200', swatch: 'bg-sky-500' },
  { key: 'emerald', label: 'Émeraude', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200', dot: 'bg-emerald-500', border: 'border-emerald-200', swatch: 'bg-emerald-500' },
  { key: 'cyan', label: 'Cyan', badge: 'bg-cyan-50 text-cyan-800 border-cyan-200', dot: 'bg-cyan-500', border: 'border-cyan-200', swatch: 'bg-cyan-500' },
  { key: 'amber', label: 'Ambre', badge: 'bg-amber-50 text-amber-800 border-amber-200', dot: 'bg-amber-500', border: 'border-amber-200', swatch: 'bg-amber-500' },
  { key: 'violet', label: 'Violet', badge: 'bg-violet-50 text-violet-800 border-violet-200', dot: 'bg-violet-500', border: 'border-violet-200', swatch: 'bg-violet-500' },
  { key: 'indigo', label: 'Indigo', badge: 'bg-indigo-50 text-indigo-800 border-indigo-200', dot: 'bg-indigo-500', border: 'border-indigo-200', swatch: 'bg-indigo-500' },
  { key: 'rose', label: 'Rose', badge: 'bg-rose-50 text-rose-800 border-rose-200', dot: 'bg-rose-500', border: 'border-rose-200', swatch: 'bg-rose-500' },
  { key: 'slate', label: 'Ardoise', badge: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-500', border: 'border-slate-200', swatch: 'bg-slate-500' },
];

export function getTaxonomyColorStyle(color?: string): TaxonomyColorStyle {
  return TAXONOMY_COLOR_PALETTE.find((item) => item.key === color) ?? TAXONOMY_COLOR_PALETTE[0]!;
}

const DEFAULT_VEHICLE_COLORS: Record<string, string> = {
  moto: 'amber',
  berline: 'sky',
  suv: 'emerald',
  pickup: 'cyan',
  minibus: 'indigo',
  truck: 'slate',
};

export const DEFAULT_SERVICE_TYPES: ServiceTypeDefinition[] = [
  {
    id: 'lavage_exterieur',
    name: 'Lavage extérieur',
    description: 'Prélavage, mousse, rinçage, carrosserie, jantes et vitres extérieures.',
    color: 'sky',
    defaultPricingMode: 'by_vehicle',
    defaultEstimatedMinutes: 20,
    enabled: true,
    sortOrder: 0,
    isCustom: false,
  },
  {
    id: 'lavage_interieur',
    name: 'Nettoyage intérieur',
    description: 'Aspiration, dépoussiérage, plastiques, vitres intérieures et coffre.',
    color: 'cyan',
    defaultPricingMode: 'by_vehicle',
    defaultEstimatedMinutes: 25,
    enabled: true,
    sortOrder: 1,
    isCustom: false,
  },
  {
    id: 'lavage_complet',
    name: 'Lavage complet',
    description: 'Prestations combinées intérieur et extérieur ou forfaits clés en main.',
    color: 'emerald',
    defaultPricingMode: 'by_vehicle',
    defaultEstimatedMinutes: 40,
    enabled: true,
    sortOrder: 2,
    isCustom: false,
  },
  {
    id: 'detailing',
    name: 'Detailing & Rénovation',
    description: 'Polissage, lustre, décontamination, rénovation optiques et protections.',
    color: 'violet',
    defaultPricingMode: 'on_quote',
    defaultEstimatedMinutes: 120,
    enabled: true,
    sortOrder: 3,
    isCustom: false,
  },
  {
    id: 'entretien_moteur',
    name: 'Entretien & Mécanique légère',
    description: 'Moteur, châssis, graissage, contrôles rapides et petits services atelier.',
    color: 'amber',
    defaultPricingMode: 'fixed',
    defaultEstimatedMinutes: 30,
    enabled: true,
    sortOrder: 4,
    isCustom: false,
  },
  {
    id: 'pressing_textile',
    name: 'Pressing & Textiles',
    description: 'Shampouinage sièges, moquettes, tapis, ciel de toit et cuirs.',
    color: 'rose',
    defaultPricingMode: 'by_quantity',
    defaultEstimatedMinutes: 45,
    enabled: true,
    sortOrder: 5,
    isCustom: false,
  },
  {
    id: 'flotte_pro',
    name: 'Flotte & Professionnels',
    description: 'Offres dédiées entreprises, VTC, taxis, utilitaires et poids lourds.',
    color: 'indigo',
    defaultPricingMode: 'by_vehicle',
    defaultEstimatedMinutes: 35,
    enabled: true,
    sortOrder: 6,
    isCustom: false,
  },
  {
    id: 'service_mobile',
    name: 'Intervention à domicile',
    description: 'Déplacement sur site, bureau ou domicile avec matériel autonome.',
    color: 'slate',
    defaultPricingMode: 'on_quote',
    defaultEstimatedMinutes: 60,
    enabled: false,
    sortOrder: 7,
    isCustom: false,
  },
];

export interface StationTaxonomyPreset {
  id: string;
  name: string;
  description: string;
  enabledVehicleIds: BaseVehicleType[];
  enabledServiceTypeIds: string[];
}

export const STATION_TAXONOMY_PRESETS: StationTaxonomyPreset[] = [
  {
    id: 'standard',
    name: 'Station standard',
    description: 'Motos à minibus, lavages complet, extérieur, intérieur et pressing.',
    enabledVehicleIds: ['moto', 'berline', 'suv', 'pickup', 'minibus'],
    enabledServiceTypeIds: ['lavage_exterieur', 'lavage_interieur', 'lavage_complet', 'pressing_textile', 'entretien_moteur'],
  },
  {
    id: 'detailing',
    name: 'Centre Detailing',
    description: 'Véhicules légers avec focus rénovation, céramique et pressing haut de gamme.',
    enabledVehicleIds: ['berline', 'suv', 'pickup'],
    enabledServiceTypeIds: ['lavage_exterieur', 'lavage_interieur', 'lavage_complet', 'detailing', 'pressing_textile'],
  },
  {
    id: 'fleet_heavy',
    name: 'Poids lourds & Flottes',
    description: 'Pick-up, minibus et camions avec prestations flottes et châssis/moteur.',
    enabledVehicleIds: ['pickup', 'minibus', 'truck'],
    enabledServiceTypeIds: ['lavage_exterieur', 'lavage_complet', 'entretien_moteur', 'flotte_pro'],
  },
  {
    id: 'express_mobile',
    name: 'Motos & Express',
    description: 'Rotation rapide motos/berlines/SUV et interventions à domicile.',
    enabledVehicleIds: ['moto', 'berline', 'suv'],
    enabledServiceTypeIds: ['lavage_exterieur', 'lavage_complet', 'service_mobile'],
  },
];

export function slugifyTaxonomyId(value: string, prefix = 'cat'): string {
  const normalized = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  if (normalized.length >= 2) return normalized;
  return `${prefix}_${Date.now().toString(36).slice(-5)}`;
}

export function inferServiceTypeIdFromCategory(categoryName: string): string {
  const lower = categoryName.trim().toLocaleLowerCase('fr-FR');
  if (lower.includes('detail') || lower.includes('rénov') || lower.includes('renov') || lower.includes('protect') || lower.includes('traitement')) {
    return 'detailing';
  }
  if (lower.includes('moteur') || lower.includes('châssis') || lower.includes('chassis') || lower.includes('mécani') || lower.includes('entretien')) {
    return 'entretien_moteur';
  }
  if (lower.includes('pressing') || lower.includes('textile') || lower.includes('siège') || lower.includes('tapis')) {
    return 'pressing_textile';
  }
  if (lower.includes('flotte') || lower.includes('pro') || lower.includes('poids lourd') || lower.includes('utilitaire')) {
    return 'flotte_pro';
  }
  if (lower.includes('domicile') || lower.includes('mobile')) {
    return 'service_mobile';
  }
  if (lower.includes('intérieur') || lower.includes('interieur')) {
    return 'lavage_interieur';
  }
  if (lower.includes('complet')) {
    return 'lavage_complet';
  }
  return 'lavage_exterieur';
}

export function getDefaultVehicleCategories(): VehicleCategoryDefinition[] {
  return VEHICLE_CATEGORIES.map((category, index) => ({
    ...category,
    baseType: category.id as BaseVehicleType,
    color: DEFAULT_VEHICLE_COLORS[category.id] ?? 'slate',
    enabled: true,
    sortOrder: index,
    isCustom: false,
  }));
}

export function getDefaultServiceTypes(): ServiceTypeDefinition[] {
  return DEFAULT_SERVICE_TYPES.map((item) => ({ ...item }));
}

export function buildDefaultServiceCategories(
  categoryNames: string[] = GLOBAL_SERVICE_CATEGORIES
): ServiceCategoryDefinition[] {
  const seen = new Set<string>();
  const result: ServiceCategoryDefinition[] = [];
  for (const raw of categoryNames) {
    const name = raw.trim();
    const key = name.toLocaleLowerCase('fr-FR');
    if (!name || seen.has(key)) continue;
    seen.add(key);
    const serviceTypeId = inferServiceTypeIdFromCategory(name);
    const linkedType = DEFAULT_SERVICE_TYPES.find((t) => t.id === serviceTypeId);
    let id = slugifyTaxonomyId(name, 'cat');
    if (result.some((item) => item.id === id)) {
      id = `${id}_${result.length + 1}`;
    }
    result.push({
      id,
      name,
      description: '',
      color: linkedType?.color ?? TAXONOMY_COLOR_PALETTE[result.length % TAXONOMY_COLOR_PALETTE.length]!.key,
      serviceTypeId,
      enabled: true,
      sortOrder: result.length,
      isCustom: !GLOBAL_SERVICE_CATEGORIES.some((g) => g.toLocaleLowerCase('fr-FR') === key),
    });
  }
  return result;
}

export function getStationVehicleCategories(
  pricing?: Pick<StationPricing, 'vehicleCategories'> | null,
  options: { includeDisabled?: boolean } = {}
): VehicleCategoryDefinition[] {
  const source =
    Array.isArray(pricing?.vehicleCategories) && pricing.vehicleCategories.length > 0
      ? pricing.vehicleCategories
      : getDefaultVehicleCategories();
  const sorted = [...source].sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
  return options.includeDisabled ? sorted : sorted.filter((item) => item.enabled !== false);
}

export function getStationServiceTypes(
  pricing?: Pick<StationPricing, 'serviceTypes'> | null,
  options: { includeDisabled?: boolean } = {}
): ServiceTypeDefinition[] {
  const source =
    Array.isArray(pricing?.serviceTypes) && pricing.serviceTypes.length > 0
      ? pricing.serviceTypes
      : getDefaultServiceTypes();
  const sorted = [...source].sort((a, b) => a.sortOrder - b.sortOrder);
  return options.includeDisabled ? sorted : sorted.filter((item) => item.enabled);
}

export function getStationServiceCategories(
  pricing?: Pick<StationPricing, 'serviceCategories' | 'categories' | 'services' | 'formulas'> | null,
  options: { includeDisabled?: boolean } = {}
): ServiceCategoryDefinition[] {
  let source: ServiceCategoryDefinition[];
  if (Array.isArray(pricing?.serviceCategories) && pricing.serviceCategories.length > 0) {
    source = pricing.serviceCategories;
  } else {
    const names = [
      ...(pricing?.categories ?? GLOBAL_SERVICE_CATEGORIES),
      ...(pricing?.services ?? []).map((s) => s.category),
      ...(pricing?.formulas ?? []).map((f) => f.category || 'Autres'),
    ];
    source = buildDefaultServiceCategories(names);
  }
  const sorted = [...source].sort((a, b) => a.sortOrder - b.sortOrder);
  return options.includeDisabled ? sorted : sorted.filter((item) => item.enabled);
}

export function getVehicleCategoryMeta(
  id: VehicleType,
  pricing?: Pick<StationPricing, 'vehicleCategories'> | null
): VehicleCategoryDefinition {
  const found = getStationVehicleCategories(pricing, { includeDisabled: true }).find((item) => item.id === id);
  if (found) return found;
  const fallback = VEHICLE_CATEGORIES.find((item) => item.id === id);
  if (fallback) {
    return { ...fallback, baseType: fallback.id as BaseVehicleType, color: DEFAULT_VEHICLE_COLORS[fallback.id] ?? 'slate', enabled: true };
  }
  const pretty = String(id).replace(/[_-]+/g, ' ').trim();
  const label = pretty ? pretty.charAt(0).toUpperCase() + pretty.slice(1) : String(id);
  return {
    id,
    label,
    shortLabel: label.slice(0, 14),
    description: 'Catégorie personnalisée',
    multiplier: 1,
    baseType: 'berline',
    color: 'slate',
    enabled: true,
    isCustom: true,
  };
}

/** Ensure flat pricing.categories: string[] stays in sync with enriched serviceCategories and referenced items. */
export function syncPricingCategories(pricing: StationPricing): StationPricing {
  const enriched = getStationServiceCategories(pricing, { includeDisabled: true });
  const existingKeys = new Set(enriched.map((c) => c.name.trim().toLocaleLowerCase('fr-FR')));
  const nextEnriched = [...enriched];

  const referencedNames = [
    ...(pricing.services ?? []).map((s) => s.category),
    ...pricing.formulas.map((f) => f.category || 'Autres'),
  ];
  for (const raw of referencedNames) {
    const name = raw.trim();
    const key = name.toLocaleLowerCase('fr-FR');
    if (!name || existingKeys.has(key)) continue;
    existingKeys.add(key);
    const serviceTypeId = inferServiceTypeIdFromCategory(name);
    const linkedType = getStationServiceTypes(pricing, { includeDisabled: true }).find((t) => t.id === serviceTypeId);
    let id = slugifyTaxonomyId(name, 'cat');
    if (nextEnriched.some((item) => item.id === id)) id = `${id}_${nextEnriched.length + 1}`;
    nextEnriched.push({
      id,
      name,
      description: '',
      color: linkedType?.color ?? 'slate',
      serviceTypeId,
      enabled: true,
      sortOrder: nextEnriched.length,
      isCustom: true,
    });
  }

  return {
    ...pricing,
    serviceCategories: nextEnriched.map((item, idx) => ({ ...item, sortOrder: idx })),
    categories: nextEnriched.map((item) => item.name),
  };
}

export const DEFAULT_EQUIPMENTS: StationEquipment[] = [
  {
    id: 'eq_nhp',
    sourceGlobalId: 'eq_nhp',
    name: 'Nettoyeur haute pression',
    description: 'Lance haute pression pour prélavage, rinçage et passages de roues.',
    quantity: 2,
    status: 'operational',
  },
  {
    id: 'eq_vac',
    sourceGlobalId: 'eq_vac',
    name: 'Aspirateur professionnel',
    description: 'Aspirateur eau et poussière haute capacité pour habitacle et coffre.',
    quantity: 2,
    status: 'operational',
  },
  {
    id: 'eq_steam',
    sourceGlobalId: 'eq_steam',
    name: 'Nettoyeur vapeur',
    description: 'Vapeur sèche pour moteur, aérateurs, désinfection et plastiques.',
    quantity: 1,
    status: 'operational',
  },
  {
    id: 'eq_extractor',
    sourceGlobalId: 'eq_extractor',
    name: 'Injecteur-extracteur',
    description: 'Machine de pressing professionnel pour sièges, moquettes et tapis.',
    quantity: 1,
    status: 'operational',
  },
  {
    id: 'eq_polisher',
    sourceGlobalId: 'eq_polisher',
    name: 'Polisseuse professionnelle',
    description: 'Polisseuse orbitale/rotative pour correction de micro-rayures et lustrage.',
    quantity: 1,
    status: 'operational',
  },
  {
    id: 'eq_detailing',
    sourceGlobalId: 'eq_detailing',
    name: 'Matériel de detailing',
    description: 'Pinceaux doux, microfibres, barres d’argile et lampes d’inspection.',
    quantity: 1,
    status: 'operational',
  },
  {
    id: 'eq_engine_kit',
    sourceGlobalId: 'eq_engine_kit',
    name: 'Matériel de nettoyage moteur',
    description: 'Protections électriques, dégraissants isolants et souffleur d’air comprimé.',
    quantity: 1,
    status: 'operational',
  },
  {
    id: 'eq_truck_bay',
    sourceGlobalId: 'eq_truck_bay',
    name: 'Aire de lavage poids lourds',
    description: 'Piste renforcée et passerelle pour camions, bennes et remorques.',
    quantity: 0,
    status: 'unavailable',
  },
  {
    id: 'eq_surface_kit',
    sourceGlobalId: 'eq_surface_kit',
    name: 'Matériel de traitement des surfaces',
    description: 'Applicateurs céramique, cires protectrices et traitement cuir/plastiques.',
    quantity: 1,
    status: 'operational',
  },
  {
    id: 'eq_drying_bay',
    sourceGlobalId: 'eq_drying_bay',
    name: 'Espace de séchage',
    description: 'Zone ombragée dédiée au séchage, vitres et contrôle finition.',
    quantity: 2,
    status: 'operational',
  },
];

export const DEFAULT_SUPPLEMENTS: ServiceSupplement[] = [
  {
    id: 'sup_tres_sale',
    name: 'Véhicule très sale',
    description: 'Poussière rouge abondante ou encrassement important.',
    pricingMode: 'by_vehicle',
    amount: 1000,
    vehicleAmounts: { moto: 300, berline: 1000, suv: 1500, pickup: 1500, minibus: 2000, truck: 3500 },
    enabled: true,
    requiresClientApproval: true,
  },
  {
    id: 'sup_boue',
    name: 'Boue importante',
    description: 'Présence épaisse de boue sur la carrosserie, les arches et le châssis.',
    pricingMode: 'by_vehicle',
    amount: 1500,
    vehicleAmounts: { moto: 500, berline: 1500, suv: 2000, pickup: 2500, minibus: 3000, truck: 5000 },
    enabled: true,
    requiresClientApproval: true,
  },
  {
    id: 'sup_poils',
    name: 'Présence de poils d’animaux',
    description: 'Aspiration minutieuse et brossage électrostatique des fibres.',
    pricingMode: 'fixed',
    amount: 2000,
    enabled: true,
    requiresClientApproval: true,
  },
  {
    id: 'sup_taches',
    name: 'Taches difficiles',
    description: 'Goudron, résine, graisse ou taches incrustées sur tissus.',
    pricingMode: 'fixed',
    amount: 1500,
    enabled: true,
    requiresClientApproval: true,
  },
  {
    id: 'sup_gabarit',
    name: 'Dimensions exceptionnelles',
    description: 'Véhicule rallongé, rehaussé ou galerie encombrante.',
    pricingMode: 'fixed',
    amount: 2000,
    enabled: true,
    requiresClientApproval: true,
  },
  {
    id: 'sup_urgent',
    name: 'Intervention urgente',
    description: 'Passage prioritaire immédiat hors file d’attente.',
    pricingMode: 'fixed',
    amount: 1500,
    enabled: true,
    requiresClientApproval: true,
  },
  {
    id: 'sup_domicile',
    name: 'Déplacement à domicile',
    description: 'Prestation mobile dans le secteur d’Abidjan (selon distance).',
    pricingMode: 'fixed',
    amount: 3000,
    enabled: true,
    requiresClientApproval: true,
  },
  {
    id: 'sup_specialise',
    name: 'Nettoyage spécialisé',
    description: 'Traitement spécifique après inspection (moisissure, sable, odeurs tenaces).',
    pricingMode: 'fixed',
    amount: 2500,
    enabled: true,
    requiresClientApproval: true,
  },
];

interface SeedServiceSpec {
  id: string;
  name: string;
  category: string;
  description: string;
  compatibleVehicles: VehicleType[];
  compatibility?: Partial<Record<VehicleType, CompatibilityStatus>>;
  recommendedTier: ServiceTier;
  estimatedMinutes: number;
  pricingMode?: ServicePricingMode;
  basePrice: number;
  vehiclePrices?: Partial<Record<VehicleType, number>>;
  unitLabel?: string;
  requiredEquipmentIds?: string[];
  optionalEquipmentIds?: string[];
  instructions?: string;
  isAddon?: boolean;
}

function makeVehiclePrices(
  baseBerline: number,
  compatible: VehicleType[],
  overrides?: Partial<Record<VehicleType, number>>
): Partial<Record<VehicleType, number>> {
  const result: Partial<Record<VehicleType, number>> = {};
  for (const vehicle of compatible) {
    if (typeof overrides?.[vehicle] === 'number') {
      result[vehicle] = Math.max(0, Math.round(overrides[vehicle]!));
      continue;
    }
    const def = VEHICLE_CATEGORIES.find((entry) => entry.id === vehicle);
    const mult = def?.multiplier ?? 1;
    // Indicative starting values rounded to 100 FCFA; Owners customize every price independently.
    result[vehicle] = Math.max(0, Math.round((baseBerline * mult) / 100) * 100);
  }
  return result;
}

function buildSeedService(spec: SeedServiceSpec): ServiceDefinition {
  const pricingMode = spec.pricingMode ?? 'by_vehicle';
  return {
    id: spec.id,
    sourceGlobalId: spec.id,
    sourceVersion: GLOBAL_CATALOG_VERSION,
    name: spec.name,
    category: spec.category,
    description: spec.description,
    compatibleVehicles: [...spec.compatibleVehicles],
    ...(spec.compatibility ? { compatibility: { ...spec.compatibility } } : {}),
    recommendedTier: spec.recommendedTier,
    estimatedMinutes: spec.estimatedMinutes,
    pricingMode,
    basePrice: Math.max(0, Math.round(spec.basePrice)),
    vehiclePrices: pricingMode === 'fixed'
      ? {}
      : makeVehiclePrices(spec.basePrice, spec.compatibleVehicles, spec.vehiclePrices),
    ...(spec.unitLabel ? { unitLabel: spec.unitLabel } : {}),
    indicativePrice: Math.max(0, Math.round(spec.basePrice)),
    requiredEquipmentIds: [...(spec.requiredEquipmentIds ?? [])],
    ...(spec.optionalEquipmentIds ? { optionalEquipmentIds: [...spec.optionalEquipmentIds] } : {}),
    ...(spec.instructions ? { instructions: spec.instructions } : {}),
    enabled: true,
    archived: false,
    isAddon: spec.isAddon ?? true,
    updatedAt: GLOBAL_CATALOG_PUBLISHED_AT,
  };
}

const RAW_GLOBAL_SERVICES: SeedServiceSpec[] = [
  // A. Lavage extérieur
  { id: 'svc_ext_simple', name: 'Lavage extérieur simple', category: 'Lavage extérieur', description: 'Nettoyage complet de la carrosserie au shampoing neutre.', compatibleVehicles: ALL_VEHICLE_TYPES, recommendedTier: 'standard', estimatedMinutes: 15, basePrice: 1500, requiredEquipmentIds: ['eq_nhp'] },
  { id: 'svc_ext_prelavage', name: 'Prélavage carrosserie', category: 'Lavage extérieur', description: 'Mousse active pour ramollir boue et poussière avant frottement.', compatibleVehicles: ALL_VEHICLE_TYPES, recommendedTier: 'standard', estimatedMinutes: 10, basePrice: 500, requiredEquipmentIds: ['eq_nhp'] },
  { id: 'svc_ext_hp', name: 'Lavage haute pression', category: 'Lavage extérieur', description: 'Décapage contrôlé à la lance haute pression sur surfaces adaptées.', compatibleVehicles: ALL_VEHICLE_TYPES, recommendedTier: 'standard', estimatedMinutes: 15, basePrice: 1000, requiredEquipmentIds: ['eq_nhp'] },
  { id: 'svc_ext_manuel', name: 'Lavage manuel', category: 'Lavage extérieur', description: 'Lavage soigné au gant microfibre avec méthode deux seaux.', compatibleVehicles: ALL_VEHICLE_TYPES, recommendedTier: 'standard', estimatedMinutes: 20, basePrice: 1500 },
  { id: 'svc_jantes', name: 'Nettoyage des jantes', category: 'Jantes et pneumatiques', description: 'Décrassage des jantes alu ou tôle et évacuation poussière de frein.', compatibleVehicles: ALL_VEHICLE_TYPES, recommendedTier: 'standard', estimatedMinutes: 10, basePrice: 500, optionalEquipmentIds: ['eq_nhp'] },
  { id: 'svc_pneus', name: 'Nettoyage des pneus', category: 'Jantes et pneumatiques', description: 'Brossage des flancs de pneus et finition noir profond.', compatibleVehicles: ALL_VEHICLE_TYPES, recommendedTier: 'standard', estimatedMinutes: 8, basePrice: 500 },
  { id: 'svc_passages_roues', name: 'Nettoyage des passages de roues', category: 'Jantes et pneumatiques', description: 'Dégraissage et rinçage haute pression des arches de roues.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'premium', estimatedMinutes: 12, basePrice: 1000, requiredEquipmentIds: ['eq_nhp'] },
  { id: 'svc_ext_bas_caisse', name: 'Nettoyage des bas de caisse', category: 'Lavage extérieur', description: 'Retrait du goudron et de la boue accumulés sous les portes.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'standard', estimatedMinutes: 10, basePrice: 1000, requiredEquipmentIds: ['eq_nhp'] },
  { id: 'svc_ext_vitres', name: 'Nettoyage des vitres', category: 'Lavage extérieur', description: 'Nettoyage sans traces du pare-brise et des vitres extérieures.', compatibleVehicles: ALL_VEHICLE_TYPES, recommendedTier: 'standard', estimatedMinutes: 8, basePrice: 500 },
  { id: 'svc_ext_retroviseurs', name: 'Nettoyage des rétroviseurs', category: 'Lavage extérieur', description: 'Nettoyage et dégraissage des miroirs et coques.', compatibleVehicles: ALL_VEHICLE_TYPES, recommendedTier: 'standard', estimatedMinutes: 5, basePrice: 300 },
  { id: 'svc_ext_marchepieds', name: 'Lavage des marchepieds', category: 'Lavage extérieur', description: 'Nettoyage et séchage des seuils de portes et marchepieds.', compatibleVehicles: ['suv', 'pickup', 'minibus', 'truck'], recommendedTier: 'standard', estimatedMinutes: 8, basePrice: 500 },
  { id: 'svc_ext_coffre', name: 'Nettoyage extérieur du coffre', category: 'Lavage extérieur', description: 'Nettoyage des gouttières et joints extérieurs du hayon ou coffre.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'premium', estimatedMinutes: 8, basePrice: 500 },
  { id: 'svc_ext_rincage_sechage', name: 'Rinçage et séchage', category: 'Lavage extérieur', description: 'Rinçage complet et séchage sans traces à la microfibre.', compatibleVehicles: ALL_VEHICLE_TYPES, recommendedTier: 'standard', estimatedMinutes: 10, basePrice: 500, optionalEquipmentIds: ['eq_drying_bay'] },
  { id: 'svc_ext_finition', name: 'Application d’un produit de finition', category: 'Lavage extérieur', description: 'Spray de brillance et protection légère hydrophobe.', compatibleVehicles: ALL_VEHICLE_TYPES, recommendedTier: 'standard', estimatedMinutes: 10, basePrice: 1000 },

  // B. Nettoyage intérieur
  { id: 'svc_int_aspi_sieges', name: 'Aspiration des sièges', category: 'Nettoyage intérieur', description: 'Aspiration minutieuse des assises, dossiers et coutures.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'standard', estimatedMinutes: 10, basePrice: 700, requiredEquipmentIds: ['eq_vac'] },
  { id: 'svc_int_aspi_plancher', name: 'Aspiration du plancher', category: 'Nettoyage intérieur', description: 'Aspiration rapide ou approfondie de tout l’habitacle.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'standard', estimatedMinutes: 10, basePrice: 700, requiredEquipmentIds: ['eq_vac'] },
  { id: 'svc_int_aspi_coffre', name: 'Aspiration du coffre', category: 'Nettoyage intérieur', description: 'Aspiration et dépoussiérage complet du coffre arrière.', compatibleVehicles: LIGHT_VEHICLES, recommendedTier: 'premium', estimatedMinutes: 10, basePrice: 800, requiredEquipmentIds: ['eq_vac'] },
  { id: 'svc_int_tableau_bord', name: 'Nettoyage du tableau de bord', category: 'Nettoyage intérieur', description: 'Dépoussiérage et nettoyage antistatique des plastiques.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'standard', estimatedMinutes: 10, basePrice: 700 },
  { id: 'svc_int_console', name: 'Nettoyage de la console centrale', category: 'Nettoyage intérieur', description: 'Soin des commandes, rangements et accoudoir central.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'premium', estimatedMinutes: 8, basePrice: 600 },
  { id: 'svc_int_portes', name: 'Nettoyage des panneaux de portes', category: 'Nettoyage intérieur', description: 'Dégraissage et entretien des garnitures et vide-poches.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'premium', estimatedMinutes: 10, basePrice: 700 },
  { id: 'svc_int_aerateurs', name: 'Nettoyage des aérateurs', category: 'Nettoyage intérieur', description: 'Dépoussiérage au pinceau fin des grilles de ventilation.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'premium', estimatedMinutes: 8, basePrice: 600, optionalEquipmentIds: ['eq_steam'] },
  { id: 'svc_int_vitres', name: 'Nettoyage des vitres intérieures', category: 'Nettoyage intérieur', description: 'Nettoyage anti-reflets et dégraissage du pare-brise intérieur.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'standard', estimatedMinutes: 8, basePrice: 500 },
  { id: 'svc_int_tapis', name: 'Lavage des tapis', category: 'Nettoyage intérieur', description: 'Brossage, rinçage et séchage des tapis amovibles.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'standard', estimatedMinutes: 10, basePrice: 700, optionalEquipmentIds: ['eq_nhp'] },
  { id: 'svc_int_moquettes', name: 'Nettoyage des moquettes', category: 'Nettoyage intérieur', description: 'Détachage et brossage des moquettes fixes.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'premium', estimatedMinutes: 20, basePrice: 1500, requiredEquipmentIds: ['eq_vac'] },
  { id: 'svc_int_sieges_profond', name: 'Nettoyage approfondi des sièges', category: 'Nettoyage intérieur', description: 'Nettoyage manuel et traitement adapté au tissu ou cuir.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'premium', estimatedMinutes: 30, basePrice: 2500, requiredEquipmentIds: ['eq_vac'] },
  { id: 'svc_int_pressing_sieges', name: 'Pressing des sièges', category: 'Nettoyage intérieur', description: 'Injection-extraction complète des sièges avec produit enzymatique.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'prestige', estimatedMinutes: 60, pricingMode: 'by_vehicle', basePrice: 5000, vehiclePrices: { berline: 5000, suv: 7000, pickup: 6500, minibus: 12000, truck: 8000 }, requiredEquipmentIds: ['eq_extractor'], instructions: 'Temps de séchage indicatif : 2 à 4 heures selon ventilation.' },
  { id: 'svc_int_plafonnier', name: 'Nettoyage du plafonnier', category: 'Nettoyage intérieur', description: 'Nettoyage délicat du ciel de toit sans décollement.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'prestige', estimatedMinutes: 25, basePrice: 2500, requiredEquipmentIds: ['eq_detailing'] },
  { id: 'svc_int_dessous_sieges', name: 'Nettoyage des dessous de sièges', category: 'Nettoyage intérieur', description: 'Aspiration et dégraissage des rails et zones difficiles.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'premium', estimatedMinutes: 12, basePrice: 800, requiredEquipmentIds: ['eq_vac'] },
  { id: 'svc_int_desodorisation', name: 'Désodorisation de l’habitacle', category: 'Nettoyage intérieur', description: 'Neutralisation des odeurs tenaces et parfum longue durée.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'premium', estimatedMinutes: 10, pricingMode: 'fixed', basePrice: 1500 },
  { id: 'svc_int_antibacterien', name: 'Traitement antibactérien', category: 'Traitement et protection', description: 'Assainissement vapeur ou spray antibactérien des surfaces adaptées.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'prestige', estimatedMinutes: 20, pricingMode: 'fixed', basePrice: 2500, optionalEquipmentIds: ['eq_steam'] },

  // C. Moteur et châssis
  { id: 'svc_mot_exterieur', name: 'Nettoyage extérieur compartiment moteur', category: 'Nettoyage moteur', description: 'Dégraissage externe sécurisé hors connecteurs sensibles.', compatibleVehicles: ALL_VEHICLE_TYPES, compatibility: { moto: 'conditional', truck: 'conditional' }, recommendedTier: 'premium', estimatedMinutes: 25, basePrice: 3500, requiredEquipmentIds: ['eq_engine_kit'], instructions: 'Protéger l’alternateur et les boîtiers électroniques avant intervention.' },
  { id: 'svc_mot_faible_humidite', name: 'Nettoyage moteur à faible humidité', category: 'Nettoyage moteur', description: 'Entretien moteur à sec / chiffon microfibre et dégraissant doux.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'premium', estimatedMinutes: 30, basePrice: 4000, requiredEquipmentIds: ['eq_engine_kit'] },
  { id: 'svc_mot_vapeur', name: 'Nettoyage moteur vapeur', category: 'Nettoyage moteur', description: 'Nettoyage précis à la vapeur sèche pour moteurs modernes.', compatibleVehicles: ALL_VEHICLE_TYPES, compatibility: { moto: 'conditional', truck: 'on_quote' }, recommendedTier: 'prestige', estimatedMinutes: 35, basePrice: 5000, requiredEquipmentIds: ['eq_steam', 'eq_engine_kit'] },
  { id: 'svc_cha_accessible', name: 'Nettoyage du châssis accessible', category: 'Nettoyage châssis', description: 'Rinçage haute pression des parties accessibles du soubassement.', compatibleVehicles: ALL_VEHICLE_TYPES, compatibility: { moto: 'conditional' }, recommendedTier: 'premium', estimatedMinutes: 20, basePrice: 2500, requiredEquipmentIds: ['eq_nhp'] },
  { id: 'svc_cha_degraissage', name: 'Dégraissage du châssis', category: 'Nettoyage châssis', description: 'Dégraissant biodégradable et rinçage haute pression.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'prestige', estimatedMinutes: 30, basePrice: 4000, requiredEquipmentIds: ['eq_nhp'] },
  { id: 'svc_cha_dessous', name: 'Nettoyage des dessous accessibles', category: 'Nettoyage châssis', description: 'Retrait de boue et sable sous caisse accessible sans pont.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'premium', estimatedMinutes: 20, basePrice: 2500, requiredEquipmentIds: ['eq_nhp'] },

  // D. Detailing et rénovation
  { id: 'svc_det_decontamination', name: 'Décontamination carrosserie', category: 'Detailing automobile', description: 'Passage de barre d’argile et décontaminant ferreux.', compatibleVehicles: LIGHT_VEHICLES, recommendedTier: 'prestige', estimatedMinutes: 45, basePrice: 6000, requiredEquipmentIds: ['eq_detailing'] },
  { id: 'svc_det_polissage', name: 'Polissage de carrosserie', category: 'Detailing automobile', description: 'Polissage mécanique en une passe pour raviver la brillance.', compatibleVehicles: ALL_VEHICLE_TYPES, compatibility: { moto: 'conditional', minibus: 'conditional', truck: 'on_quote' }, recommendedTier: 'prestige', estimatedMinutes: 120, pricingMode: 'by_vehicle', basePrice: 18000, vehiclePrices: { moto: 8000, berline: 18000, suv: 24000, pickup: 22000, minibus: 35000 }, requiredEquipmentIds: ['eq_polisher', 'eq_detailing'] },
  { id: 'svc_det_micro_rayures', name: 'Correction des micro-rayures', category: 'Rénovation esthétique', description: 'Traitement ciblé des tourbillons et micro-rayures légères.', compatibleVehicles: LIGHT_VEHICLES, recommendedTier: 'prestige', estimatedMinutes: 150, pricingMode: 'on_quote', basePrice: 25000, requiredEquipmentIds: ['eq_polisher', 'eq_detailing'] },
  { id: 'svc_det_lustrage', name: 'Lustrage', category: 'Detailing automobile', description: 'Finition miroir nourrissant le vernis automobile.', compatibleVehicles: LIGHT_VEHICLES, recommendedTier: 'prestige', estimatedMinutes: 60, basePrice: 10000, requiredEquipmentIds: ['eq_polisher'] },
  { id: 'svc_det_cirage', name: 'Cirage carrosserie', category: 'Traitement et protection', description: 'Application de cire hydrophobe carnauba ou synthétique.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'prestige', estimatedMinutes: 40, basePrice: 6000, requiredEquipmentIds: ['eq_surface_kit'] },
  { id: 'svc_det_protection_peinture', name: 'Protection peinture', category: 'Traitement et protection', description: 'Scellant synthétique longue durée contre UV et pluie.', compatibleVehicles: LIGHT_VEHICLES, recommendedTier: 'prestige', estimatedMinutes: 60, basePrice: 12000, requiredEquipmentIds: ['eq_surface_kit'] },
  { id: 'svc_det_ceramique', name: 'Traitement céramique', category: 'Traitement et protection', description: 'Protection céramique hydrophobe haute résistance (sur diagnostic).', compatibleVehicles: ALL_VEHICLE_TYPES, compatibility: { moto: 'conditional', minibus: 'on_quote', truck: 'on_quote' }, recommendedTier: 'prestige', estimatedMinutes: 240, pricingMode: 'on_quote', basePrice: 80000, requiredEquipmentIds: ['eq_detailing', 'eq_surface_kit'] },
  { id: 'svc_ren_phares', name: 'Rénovation des phares', category: 'Rénovation esthétique', description: 'Ponçage fin, polissage et protection UV des optiques ternies.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'prestige', estimatedMinutes: 45, pricingMode: 'fixed', basePrice: 7000, requiredEquipmentIds: ['eq_polisher'] },
  { id: 'svc_ren_plastiques', name: 'Rénovation des plastiques', category: 'Rénovation esthétique', description: 'Ravivage et protection UV des plastiques extérieurs décolorés.', compatibleVehicles: ALL_VEHICLE_TYPES, recommendedTier: 'prestige', estimatedMinutes: 25, basePrice: 3000, requiredEquipmentIds: ['eq_surface_kit'] },
  { id: 'svc_det_cuir', name: 'Nettoyage et traitement du cuir', category: 'Detailing automobile', description: 'Nettoyage doux au savon cuir et baume nourrissant mat.', compatibleVehicles: LIGHT_VEHICLES, recommendedTier: 'prestige', estimatedMinutes: 50, basePrice: 8000, requiredEquipmentIds: ['eq_detailing', 'eq_surface_kit'] },
  { id: 'svc_pro_vitres_hydro', name: 'Protection hydrophobe des vitres', category: 'Traitement et protection', description: 'Traitement anti-pluie pour une meilleure visibilité routière.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'prestige', estimatedMinutes: 25, pricingMode: 'fixed', basePrice: 4000, requiredEquipmentIds: ['eq_surface_kit'] },
  { id: 'svc_det_finition_avancee', name: 'Finition esthétique avancée', category: 'Detailing automobile', description: 'Contrôle final sous éclairage et retouches détails extérieurs/intérieurs.', compatibleVehicles: LIGHT_VEHICLES, recommendedTier: 'prestige', estimatedMinutes: 25, basePrice: 4000, requiredEquipmentIds: ['eq_detailing'] },

  // E. Prestations motos et tricycles
  { id: 'svc_moto_complet', name: 'Lavage complet moto', category: 'Services motos', description: 'Prélavage, lavage manuel, rinçage et séchage moto/tricycle.', compatibleVehicles: ['moto'], recommendedTier: 'standard', estimatedMinutes: 20, basePrice: 1000, vehiclePrices: { moto: 1000 }, requiredEquipmentIds: ['eq_nhp'] },
  { id: 'svc_moto_carenages', name: 'Nettoyage des carénages', category: 'Services motos', description: 'Lavage doux et dégraissage des plastiques peints.', compatibleVehicles: ['moto'], recommendedTier: 'standard', estimatedMinutes: 10, basePrice: 500, vehiclePrices: { moto: 500 } },
  { id: 'svc_moto_reservoir', name: 'Nettoyage du réservoir', category: 'Services motos', description: 'Nettoyage sans rayures et brillance du réservoir.', compatibleVehicles: ['moto'], recommendedTier: 'premium', estimatedMinutes: 8, basePrice: 500, vehiclePrices: { moto: 500 } },
  { id: 'svc_moto_jantes', name: 'Nettoyage jantes moto', category: 'Services motos', description: 'Dégraissage des jantes, rayons et moyeux moto.', compatibleVehicles: ['moto'], recommendedTier: 'standard', estimatedMinutes: 10, basePrice: 500, vehiclePrices: { moto: 500 } },
  { id: 'svc_moto_garde_boue', name: 'Nettoyage des garde-boue', category: 'Services motos', description: 'Évacuation boue et poussière sous les garde-boue.', compatibleVehicles: ['moto'], recommendedTier: 'standard', estimatedMinutes: 8, basePrice: 400, vehiclePrices: { moto: 400 } },
  { id: 'svc_moto_chaine', name: 'Nettoyage de chaîne', category: 'Services motos', description: 'Brossage de la chaîne secondaire moto.', compatibleVehicles: ['moto'], recommendedTier: 'premium', estimatedMinutes: 10, basePrice: 700, vehiclePrices: { moto: 700 } },
  { id: 'svc_moto_degraissage_chaine', name: 'Dégraissage de chaîne', category: 'Services motos', description: 'Dégraissant chaîne compatible joints toriques.', compatibleVehicles: ['moto'], recommendedTier: 'premium', estimatedMinutes: 10, basePrice: 800, vehiclePrices: { moto: 800 } },
  { id: 'svc_moto_lub_chaine', name: 'Lubrification de chaîne', category: 'Services motos', description: 'Application de graisse chaîne longue tenue après séchage.', compatibleVehicles: ['moto'], recommendedTier: 'premium', estimatedMinutes: 8, basePrice: 700, vehiclePrices: { moto: 700 } },
  { id: 'svc_moto_plastiques', name: 'Protection plastiques moto', category: 'Services motos', description: 'Protection UV mate ou satinée des plastiques et surfaces compatibles.', compatibleVehicles: ['moto'], recommendedTier: 'prestige', estimatedMinutes: 12, basePrice: 1000, vehiclePrices: { moto: 1000 }, optionalEquipmentIds: ['eq_surface_kit'] },

  // F. Utilitaires, minicars et poids lourds
  { id: 'svc_ut_cabine', name: 'Nettoyage cabine conducteur', category: 'Services véhicules utilitaires', description: 'Nettoyage complet poste de conduite, volant et tableau de bord.', compatibleVehicles: ['pickup', 'minibus', 'truck'], recommendedTier: 'standard', estimatedMinutes: 25, basePrice: 2500, vehiclePrices: { pickup: 2500, minibus: 3000, truck: 4500 }, requiredEquipmentIds: ['eq_vac'] },
  { id: 'svc_ut_rangees', name: 'Nettoyage des rangées de sièges', category: 'Services véhicules utilitaires', description: 'Aspiration et lavage des assises collectives.', compatibleVehicles: ['minibus'], recommendedTier: 'standard', estimatedMinutes: 30, pricingMode: 'by_quantity', basePrice: 1000, unitLabel: 'rangée', vehiclePrices: { minibus: 1000 }, requiredEquipmentIds: ['eq_vac'] },
  { id: 'svc_ut_poignees', name: 'Nettoyage et désinfection poignées', category: 'Services véhicules utilitaires', description: 'Entretien des barres de maintien et poignées de transport.', compatibleVehicles: ['minibus', 'truck'], recommendedTier: 'standard', estimatedMinutes: 10, basePrice: 800, vehiclePrices: { minibus: 800, truck: 1000 } },
  { id: 'svc_ut_marches', name: 'Nettoyage des marches d’accès', category: 'Services véhicules utilitaires', description: 'Brossage et rinçage des marches et seuils.', compatibleVehicles: ['minibus', 'truck'], recommendedTier: 'standard', estimatedMinutes: 10, basePrice: 800, vehiclePrices: { minibus: 800, truck: 1200 } },
  { id: 'svc_ut_plancher', name: 'Nettoyage approfondi du plancher', category: 'Services véhicules utilitaires', description: 'Brossage et lavage humide du plancher utilitaire.', compatibleVehicles: ['pickup', 'minibus', 'truck'], recommendedTier: 'premium', estimatedMinutes: 30, basePrice: 2500, vehiclePrices: { pickup: 2500, minibus: 3500, truck: 4500 }, requiredEquipmentIds: ['eq_vac'] },
  { id: 'svc_ut_pressing_collectif', name: 'Pressing collectif des sièges', category: 'Services véhicules utilitaires', description: 'Injection-extraction des banquettes et sièges collectifs.', compatibleVehicles: ['minibus'], recommendedTier: 'prestige', estimatedMinutes: 90, pricingMode: 'on_quote', basePrice: 18000, vehiclePrices: { minibus: 18000 }, requiredEquipmentIds: ['eq_extractor'] },
  { id: 'svc_pl_caisse', name: 'Nettoyage extérieur de la caisse', category: 'Services poids lourds', description: 'Lavage complet des flancs et portes de caisse fourgon/camion.', compatibleVehicles: ['pickup', 'truck'], compatibility: { pickup: 'conditional' }, recommendedTier: 'standard', estimatedMinutes: 40, basePrice: 6000, vehiclePrices: { pickup: 3000, truck: 8000 }, requiredEquipmentIds: ['eq_nhp', 'eq_truck_bay'] },
  { id: 'svc_pl_bache', name: 'Nettoyage de bâche', category: 'Services poids lourds', description: 'Lavage et brossage de bâche camion ou utilitaire bâché.', compatibleVehicles: ['pickup', 'truck'], compatibility: { pickup: 'conditional' }, recommendedTier: 'premium', estimatedMinutes: 35, basePrice: 5000, vehiclePrices: { pickup: 2500, truck: 7000 }, requiredEquipmentIds: ['eq_nhp'] },
  { id: 'svc_pl_remorque', name: 'Nettoyage extérieur de remorque', category: 'Services poids lourds', description: 'Lavage haute pression de remorque ou semi-remorque.', compatibleVehicles: ['truck'], recommendedTier: 'standard', estimatedMinutes: 60, pricingMode: 'on_quote', basePrice: 12000, vehiclePrices: { truck: 12000 }, requiredEquipmentIds: ['eq_nhp', 'eq_truck_bay'] },
  { id: 'svc_pl_cabine', name: 'Nettoyage de cabine de camion', category: 'Services poids lourds', description: 'Nettoyage complet extérieur et vitres de cabine poids lourd.', compatibleVehicles: ['truck'], recommendedTier: 'standard', estimatedMinutes: 40, basePrice: 6000, vehiclePrices: { truck: 6000 }, requiredEquipmentIds: ['eq_nhp'] },
  { id: 'svc_pl_chassis', name: 'Nettoyage châssis poids lourd', category: 'Services poids lourds', description: 'Dégraissage et lavage haute pression du châssis poids lourd.', compatibleVehicles: ['truck'], recommendedTier: 'premium', estimatedMinutes: 50, pricingMode: 'on_quote', basePrice: 15000, vehiclePrices: { truck: 15000 }, requiredEquipmentIds: ['eq_nhp', 'eq_truck_bay'] },

  // G. Services professionnels et flottes
  { id: 'svc_pro_controle_flotte', name: 'Contrôle & lavage express flotte', category: 'Services professionnels et flottes', description: 'Protocole rapide standardisé pour flottes VTC, taxis ou entreprises.', compatibleVehicles: FOUR_WHEEL_VEHICLES, recommendedTier: 'standard', estimatedMinutes: 20, basePrice: 2000, requiredEquipmentIds: ['eq_nhp', 'eq_vac'] },
  { id: 'svc_pro_preparation_vente', name: 'Préparation véhicule avant vente', category: 'Services professionnels et flottes', description: 'Remise en beauté complète intérieur/extérieur avec photos finales.', compatibleVehicles: LIGHT_VEHICLES, recommendedTier: 'prestige', estimatedMinutes: 180, pricingMode: 'on_quote', basePrice: 35000, requiredEquipmentIds: ['eq_nhp', 'eq_vac', 'eq_polisher'] },
];

export const GLOBAL_DEFAULT_SERVICES: ServiceDefinition[] = RAW_GLOBAL_SERVICES.map(buildSeedService);

export const STANDARD_INCLUDED_IDS = [
  'svc_ext_simple',
  'svc_ext_rincage_sechage',
  'svc_jantes',
  'svc_ext_vitres',
  'svc_int_aspi_sieges',
  'svc_int_aspi_plancher',
  'svc_int_tableau_bord',
  'svc_int_tapis',
  'svc_ext_finition',
];

export const PREMIUM_INCLUDED_IDS = [
  ...STANDARD_INCLUDED_IDS,
  'svc_passages_roues',
  'svc_int_aspi_coffre',
  'svc_int_console',
  'svc_int_portes',
  'svc_int_moquettes',
  'svc_int_sieges_profond',
  'svc_int_desodorisation',
];

export const PRESTIGE_INCLUDED_IDS = [
  ...PREMIUM_INCLUDED_IDS,
  'svc_det_decontamination',
  'svc_det_polissage',
  'svc_det_lustrage',
  'svc_det_cirage',
  'svc_det_cuir',
  'svc_ren_plastiques',
  'svc_ren_phares',
];

export const GLOBAL_DEFAULT_PACKAGES: ServicePackage[] = [
  {
    id: 'pkg_standard',
    sourceGlobalId: 'pkg_standard',
    sourceVersion: GLOBAL_CATALOG_VERSION,
    name: 'Standard',
    tier: 'standard',
    description: 'Lavage courant, entretien régulier, rapidité et prix accessible.',
    serviceIds: STANDARD_INCLUDED_IDS,
    compatibleVehicles: ALL_VEHICLE_TYPES,
    pricingMode: 'by_vehicle',
    basePrice: 3000,
    vehiclePrices: { moto: 1200, berline: 3000, suv: 4000, pickup: 4500, minibus: 6000, truck: 10000 },
    estimatedMinutes: 35,
    enabled: true,
    archived: false,
    updatedAt: GLOBAL_CATALOG_PUBLISHED_AT,
  },
  {
    id: 'pkg_premium',
    sourceGlobalId: 'pkg_premium',
    sourceVersion: GLOBAL_CATALOG_VERSION,
    name: 'Premium',
    tier: 'premium',
    description: 'Nettoyage complet et approfondi extérieur, habitacle et coffre.',
    serviceIds: PREMIUM_INCLUDED_IDS,
    compatibleVehicles: ['berline', 'suv', 'pickup', 'minibus', 'truck'],
    pricingMode: 'by_vehicle',
    basePrice: 6500,
    vehiclePrices: { berline: 6500, suv: 8500, pickup: 9000, minibus: 12000, truck: 18000 },
    estimatedMinutes: 65,
    enabled: true,
    archived: false,
    updatedAt: GLOBAL_CATALOG_PUBLISHED_AT,
  },
  {
    id: 'pkg_prestige',
    sourceGlobalId: 'pkg_prestige',
    sourceVersion: GLOBAL_CATALOG_VERSION,
    name: 'Prestige',
    tier: 'prestige',
    description: 'Detailing, rénovation esthétique et remise en valeur complète.',
    serviceIds: PRESTIGE_INCLUDED_IDS,
    compatibleVehicles: ['berline', 'suv', 'pickup'],
    pricingMode: 'by_vehicle',
    basePrice: 25000,
    vehiclePrices: { berline: 25000, suv: 32000, pickup: 30000 },
    estimatedMinutes: 180,
    enabled: true,
    archived: false,
    updatedAt: GLOBAL_CATALOG_PUBLISHED_AT,
  },
];

export function createDefaultGlobalCatalog(): GlobalCatalogSnapshot {
  return {
    version: GLOBAL_CATALOG_VERSION,
    publishedAt: GLOBAL_CATALOG_PUBLISHED_AT,
    changelog: 'Catalogue initial Abidjan : 12 catégories, prestations modulaires, 3 forfaits (Standard, Premium, Prestige), 10 équipements et 8 suppléments.',
    categories: [...GLOBAL_SERVICE_CATEGORIES],
    services: GLOBAL_DEFAULT_SERVICES.map(cloneService),
    packages: GLOBAL_DEFAULT_PACKAGES.map(clonePackage),
    equipments: DEFAULT_EQUIPMENTS.map((item) => ({ ...item })),
    supplements: DEFAULT_SUPPLEMENTS.map(cloneSupplement),
  };
}

export function cloneService(service: ServiceDefinition): ServiceDefinition {
  return {
    ...service,
    compatibleVehicles: [...service.compatibleVehicles],
    ...(service.compatibility ? { compatibility: { ...service.compatibility } } : {}),
    vehiclePrices: { ...service.vehiclePrices },
    requiredEquipmentIds: [...service.requiredEquipmentIds],
    ...(service.optionalEquipmentIds ? { optionalEquipmentIds: [...service.optionalEquipmentIds] } : {}),
  };
}

export function clonePackage(pkg: ServicePackage): ServicePackage {
  return {
    ...pkg,
    serviceIds: [...pkg.serviceIds],
    compatibleVehicles: [...pkg.compatibleVehicles],
    vehiclePrices: { ...pkg.vehiclePrices },
  };
}

export function cloneSupplement(sup: ServiceSupplement): ServiceSupplement {
  return {
    ...sup,
    ...(sup.vehicleAmounts ? { vehicleAmounts: { ...sup.vehicleAmounts } } : {}),
  };
}

export function defaultLegacyFormulas(): StationFormulaPricing[] {
  return WASH_FORMULAS.map((formula) => ({
    formulaId: formula.id,
    category: formula.id === 'premium'
      ? 'Detailing'
      : formula.id === 'interieur'
        ? 'Intérieur'
        : formula.id === 'moteur'
          ? 'Moteur'
          : 'Lavage',
    name: formula.name,
    description: formula.description,
    basePrice: formula.basePrice,
    estimatedMinutes: formula.estimatedMinutes,
    enabled: true,
    vehiclePrices: makeVehiclePrices(formula.basePrice, ALL_VEHICLE_TYPES),
  }));
}

export function cloneStationPricing(pricing: StationPricing): StationPricing {
  return {
    schemaVersion: pricing.schemaVersion ?? 2,
    formulas: pricing.formulas.map((formula) => ({
      ...formula,
      vehiclePrices: { ...formula.vehiclePrices },
      ...(formula.compatibleVehicles ? { compatibleVehicles: [...formula.compatibleVehicles] } : {}),
      ...(formula.includedServiceIds ? { includedServiceIds: [...formula.includedServiceIds] } : {}),
      ...(formula.requiredEquipmentIds ? { requiredEquipmentIds: [...formula.requiredEquipmentIds] } : {}),
    })),
    ...(pricing.categories ? { categories: [...pricing.categories] } : {}),
    ...(pricing.vehicleCategories
      ? { vehicleCategories: pricing.vehicleCategories.map((item) => ({ ...item })) }
      : {}),
    ...(pricing.serviceTypes
      ? { serviceTypes: pricing.serviceTypes.map((item) => ({ ...item })) }
      : {}),
    ...(pricing.serviceCategories
      ? { serviceCategories: pricing.serviceCategories.map((item) => ({ ...item })) }
      : {}),
    ...(pricing.services ? { services: pricing.services.map(cloneService) } : {}),
    ...(pricing.packages ? { packages: pricing.packages.map(clonePackage) } : {}),
    ...(pricing.supplements ? { supplements: pricing.supplements.map(cloneSupplement) } : {}),
    ...(pricing.equipments ? { equipments: pricing.equipments.map((item) => ({ ...item })) } : {}),
    ...(pricing.globalCatalogVersion !== undefined ? { globalCatalogVersion: pricing.globalCatalogVersion } : {}),
    ...(pricing.lastSyncedAt ? { lastSyncedAt: pricing.lastSyncedAt } : {}),
    ...(pricing.updatedAt ? { updatedAt: pricing.updatedAt } : {}),
  };
}

/**
 * Upgrade any legacy StationPricing (v1 formulas only) to a full v2 local copy
 * WITHOUT modifying existing formulas or prices.
 */
export function ensureStationCatalog(
  station: Pick<Station, 'pricing'> | undefined | null,
  globalCatalog: GlobalCatalogSnapshot = createDefaultGlobalCatalog()
): StationPricing {
  const existing = station?.pricing;
  const formulas = existing?.formulas
    ? existing.formulas.map((formula) => ({ ...formula, vehiclePrices: { ...formula.vehiclePrices } }))
    : defaultLegacyFormulas();
  const hasCatalog = Boolean(existing?.services || existing?.packages || existing?.equipments || existing?.supplements);
  if (hasCatalog && existing) {
    const baseCategories = existing.categories
      ? [...existing.categories]
      : [...new Set([...GLOBAL_SERVICE_CATEGORIES, ...formulas.map((f) => f.category || 'Autres')])];
    const vehicleCategories =
      Array.isArray(existing.vehicleCategories) && existing.vehicleCategories.length > 0
        ? existing.vehicleCategories.map((item) => ({ ...item }))
        : getDefaultVehicleCategories();
    const serviceTypes =
      Array.isArray(existing.serviceTypes) && existing.serviceTypes.length > 0
        ? existing.serviceTypes.map((item) => ({ ...item }))
        : getDefaultServiceTypes();
    const serviceCategories =
      Array.isArray(existing.serviceCategories) && existing.serviceCategories.length > 0
        ? existing.serviceCategories.map((item) => ({ ...item }))
        : buildDefaultServiceCategories([
            ...baseCategories,
            ...(existing.services ?? []).map((s) => s.category),
            ...formulas.map((f) => f.category || 'Autres'),
          ]);
    return {
      schemaVersion: existing.schemaVersion ?? 2,
      formulas,
      categories: serviceCategories.map((item) => item.name),
      vehicleCategories,
      serviceTypes,
      serviceCategories,
      services: (existing.services ?? []).map(cloneService),
      packages: (existing.packages ?? []).map(clonePackage),
      supplements: (existing.supplements ?? []).map(cloneSupplement),
      equipments: (existing.equipments ?? []).map((item) => ({ ...item })),
      globalCatalogVersion: existing.globalCatalogVersion ?? globalCatalog.version,
      lastSyncedAt: existing.lastSyncedAt,
      updatedAt: existing.updatedAt,
    };
  }
  const categories = [...new Set([
    ...(existing?.categories ?? []),
    ...formulas.map((f) => f.category || 'Autres'),
    ...globalCatalog.categories,
  ])];
  const serviceCategories =
    Array.isArray(existing?.serviceCategories) && existing.serviceCategories.length > 0
      ? existing.serviceCategories.map((item) => ({ ...item }))
      : buildDefaultServiceCategories(categories);
  return {
    schemaVersion: 2,
    formulas,
    categories: serviceCategories.map((item) => item.name),
    vehicleCategories:
      Array.isArray(existing?.vehicleCategories) && existing.vehicleCategories.length > 0
        ? existing.vehicleCategories.map((item) => ({ ...item }))
        : getDefaultVehicleCategories(),
    serviceTypes:
      Array.isArray(existing?.serviceTypes) && existing.serviceTypes.length > 0
        ? existing.serviceTypes.map((item) => ({ ...item }))
        : getDefaultServiceTypes(),
    serviceCategories,
    services: globalCatalog.services.map(cloneService),
    packages: globalCatalog.packages.map(clonePackage),
    supplements: globalCatalog.supplements.map(cloneSupplement),
    equipments: globalCatalog.equipments.map((item) => ({ ...item })),
    globalCatalogVersion: globalCatalog.version,
    lastSyncedAt: globalCatalog.publishedAt,
    updatedAt: existing?.updatedAt ?? new Date().toISOString(),
  };
}

export interface CatalogUpdateDiff {
  newServices: ServiceDefinition[];
  updatedServices: Array<{ global: ServiceDefinition; local: ServiceDefinition }>;
  newPackages: ServicePackage[];
  newEquipments: StationEquipment[];
  newSupplements: ServiceSupplement[];
  newCategories: string[];
  hasUpdates: boolean;
}

/**
 * Detect available updates from the global catalog WITHOUT mutating the station's
 * local catalog. Owners explicitly review and choose what to import.
 */
export function computeCatalogUpdates(
  stationPricing: StationPricing,
  globalCatalog: GlobalCatalogSnapshot
): CatalogUpdateDiff {
  const localServices = stationPricing.services ?? [];
  const localByGlobalId = new Map<string, ServiceDefinition>();
  for (const service of localServices) {
    const key = service.sourceGlobalId ?? service.id;
    localByGlobalId.set(key, service);
  }
  const newServices = globalCatalog.services.filter(
    (globalService) => !globalService.archived && !localByGlobalId.has(globalService.id)
  );
  const updatedServices = globalCatalog.services
    .filter((globalService) => {
      if (globalService.archived) return false;
      const local = localByGlobalId.get(globalService.id);
      if (!local) return false;
      const gVersion = globalService.sourceVersion ?? globalCatalog.version;
      const lVersion = local.sourceVersion ?? 0;
      return gVersion > lVersion;
    })
    .map((globalService) => ({
      global: globalService,
      local: localByGlobalId.get(globalService.id)!,
    }));
  const localPackageGlobalIds = new Set(
    (stationPricing.packages ?? []).map((pkg) => pkg.sourceGlobalId ?? pkg.id)
  );
  const newPackages = globalCatalog.packages.filter(
    (pkg) => !pkg.archived && !localPackageGlobalIds.has(pkg.id)
  );
  const localEquipmentIds = new Set(
    (stationPricing.equipments ?? []).map((eq) => eq.sourceGlobalId ?? eq.id)
  );
  const newEquipments = globalCatalog.equipments.filter(
    (eq) => !localEquipmentIds.has(eq.sourceGlobalId ?? eq.id)
  );
  const localSupplementIds = new Set((stationPricing.supplements ?? []).map((sup) => sup.id));
  const newSupplements = globalCatalog.supplements.filter(
    (sup) => !localSupplementIds.has(sup.id)
  );
  const localCategoryKeys = new Set(
    (stationPricing.categories ?? []).map((cat) => cat.trim().toLocaleLowerCase('fr-FR'))
  );
  const newCategories = globalCatalog.categories.filter(
    (cat) => !localCategoryKeys.has(cat.trim().toLocaleLowerCase('fr-FR'))
  );
  return {
    newServices,
    updatedServices,
    newPackages,
    newEquipments,
    newSupplements,
    newCategories,
    hasUpdates:
      newServices.length > 0 ||
      updatedServices.length > 0 ||
      newPackages.length > 0 ||
      newEquipments.length > 0 ||
      newSupplements.length > 0 ||
      newCategories.length > 0,
  };
}

/**
 * Import selected global services as independent local copies into a station catalog.
 * Never mutates the global catalog or overwrites existing customized local prices unless explicitly requested.
 */
export function importGlobalServicesToStation(
  stationPricing: StationPricing,
  globalCatalog: GlobalCatalogSnapshot,
  selectedServiceIds: string[],
  options: { preserveLocalPrices?: boolean } = { preserveLocalPrices: true }
): StationPricing {
  const next = cloneStationPricing(stationPricing);
  const localServices = next.services ?? [];
  const nowIso = new Date().toISOString();
  const idSet = new Set(selectedServiceIds);
  const categories = new Set(next.categories ?? []);

  for (const globalService of globalCatalog.services) {
    if (!idSet.has(globalService.id)) continue;
    categories.add(globalService.category);
    const existingIndex = localServices.findIndex(
      (item) => (item.sourceGlobalId ?? item.id) === globalService.id
    );
    if (existingIndex === -1) {
      localServices.push({
        ...cloneService(globalService),
        sourceGlobalId: globalService.id,
        sourceVersion: globalService.sourceVersion ?? globalCatalog.version,
        updatedAt: nowIso,
      });
    } else if (options.preserveLocalPrices) {
      const local = localServices[existingIndex]!;
      localServices[existingIndex] = {
        ...local,
        description: local.description || globalService.description,
        instructions: local.instructions ?? globalService.instructions,
        sourceVersion: globalService.sourceVersion ?? globalCatalog.version,
        updatedAt: nowIso,
      };
    } else {
      localServices[existingIndex] = {
        ...cloneService(globalService),
        id: localServices[existingIndex]!.id,
        sourceGlobalId: globalService.id,
        sourceVersion: globalService.sourceVersion ?? globalCatalog.version,
        updatedAt: nowIso,
      };
    }
  }

  return {
    ...next,
    schemaVersion: 2,
    categories: [...categories],
    services: localServices,
    globalCatalogVersion: globalCatalog.version,
    lastSyncedAt: nowIso,
    updatedAt: nowIso,
  };
}

export function importGlobalPackagesToStation(
  stationPricing: StationPricing,
  globalCatalog: GlobalCatalogSnapshot,
  selectedPackageIds: string[]
): StationPricing {
  const next = cloneStationPricing(stationPricing);
  const localPackages = next.packages ?? [];
  const idSet = new Set(selectedPackageIds);
  const nowIso = new Date().toISOString();
  for (const globalPkg of globalCatalog.packages) {
    if (!idSet.has(globalPkg.id)) continue;
    const exists = localPackages.some((pkg) => (pkg.sourceGlobalId ?? pkg.id) === globalPkg.id);
    if (exists) continue;
    localPackages.push({
      ...clonePackage(globalPkg),
      sourceGlobalId: globalPkg.id,
      sourceVersion: globalPkg.sourceVersion ?? globalCatalog.version,
      updatedAt: nowIso,
    });
  }
  return {
    ...next,
    schemaVersion: 2,
    packages: localPackages,
    globalCatalogVersion: globalCatalog.version,
    lastSyncedAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Append missing global equipments to a station without modifying existing
 * station quantities or operational statuses.
 */
export function importGlobalEquipmentsToStation(
  stationPricing: StationPricing,
  globalCatalog: GlobalCatalogSnapshot,
  selectedEquipmentIds?: string[]
): StationPricing {
  const next = cloneStationPricing(stationPricing);
  const localEquipments = next.equipments ?? [];
  const existingIds = new Set(localEquipments.map((eq) => eq.sourceGlobalId ?? eq.id));
  const filter = selectedEquipmentIds ? new Set(selectedEquipmentIds) : null;
  const nowIso = new Date().toISOString();

  for (const eq of globalCatalog.equipments) {
    const key = eq.sourceGlobalId ?? eq.id;
    if (filter && !filter.has(eq.id) && !filter.has(key)) continue;
    if (existingIds.has(key)) continue;
    localEquipments.push({
      ...eq,
      sourceGlobalId: key,
      updatedAt: nowIso,
    });
    existingIds.add(key);
  }

  return {
    ...next,
    schemaVersion: 2,
    equipments: localEquipments,
    globalCatalogVersion: globalCatalog.version,
    lastSyncedAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Append missing global supplements to a station without overwriting local
 * amounts or enabled flags.
 */
export function importGlobalSupplementsToStation(
  stationPricing: StationPricing,
  globalCatalog: GlobalCatalogSnapshot,
  selectedSupplementIds?: string[]
): StationPricing {
  const next = cloneStationPricing(stationPricing);
  const localSupplements = next.supplements ?? [];
  const existingIds = new Set(localSupplements.map((sup) => sup.id));
  const filter = selectedSupplementIds ? new Set(selectedSupplementIds) : null;
  const nowIso = new Date().toISOString();

  for (const sup of globalCatalog.supplements) {
    if (filter && !filter.has(sup.id)) continue;
    if (existingIds.has(sup.id)) continue;
    localSupplements.push(cloneSupplement(sup));
    existingIds.add(sup.id);
  }

  return {
    ...next,
    schemaVersion: 2,
    supplements: localSupplements,
    globalCatalogVersion: globalCatalog.version,
    lastSyncedAt: nowIso,
    updatedAt: nowIso,
  };
}
