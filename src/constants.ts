import type {
  PaymentMethod,
  PlanDefinition,
  PlanId,
  VehicleCategoryDefinition,
  VehicleType,
  WashFormulaId,
} from './types';

export const HERO_STATION_IMAGE = '/src/assets/images/hero_wash_station_1797678579071.jpg';
export const OWNER_AVATAR_IMAGE = '/src/assets/images/avatar_owner_ci_1797678579638.jpg';
export const ADMIN_AVATAR_IMAGE = '/src/assets/images/avatar_admin_ci_1797678580174.jpg';

export const CI_CITIES_COMMUNES: { city: string; communes: string[] }[] = [
  {
    city: 'Abidjan',
    communes: [
      'Cocody',
      'Yopougon',
      'Marcory',
      'Plateau',
      'Treichville',
      'Koumassi',
      'Abobo',
      'Adjamé',
      'Port-Bouët',
      'Attécoubé',
      'Bingerville',
      'Songon',
    ],
  },
  { city: 'Bouaké', communes: ['Centre', 'Koko', 'Dar-es-Salam', 'Air France'] },
  { city: 'Yamoussoukro', communes: ['Habitat', 'Millionnaire', '220 Logements', 'N’Zuessi'] },
  { city: 'San-Pédro', communes: ['Cité', 'Bardot', 'Lac', 'Séwéké'] },
  { city: 'Korhogo', communes: ['Centre', 'Soba', 'Koko', 'Petit Paris'] },
  { city: 'Daloa', communes: ['Lobia', 'Commerce', 'Orly', 'Tazibouo'] },
];

export const PLANS: Record<PlanId, PlanDefinition> = {
  free_trial: {
    id: 'free_trial',
    name: 'Gratuit (Essai)',
    tagline: 'Pour tester votre station pendant 5 jours chronométrés',
    priceMonthly: 0,
    trialDays: 5,
    maxStations: 1,
    maxWashers: 3,
    maxManagers: 1,
    maxBays: 2,
    hasCommissions: false,
    hasInventory: false,
    hasFleetLoyalty: false,
    hasAdvancedReports: false,
    hasPrioritySupport: false,
    features: [
      'Accès complet chronométré 5 jours',
      '1 station de lavage',
      'Jusqu’à 3 laveurs enregistrés',
      '1 gérant principal',
      '2 baies de lavage actives',
      'Tickets clients & suivi caisse simple',
    ],
  },
  starter: {
    id: 'starter',
    name: 'Starter',
    tagline: 'Pour une station indépendante qui se digitalise',
    priceMonthly: 10000,
    maxStations: 1,
    maxWashers: 5,
    maxManagers: 1,
    maxBays: 4,
    hasCommissions: false,
    hasInventory: false,
    hasFleetLoyalty: false,
    hasAdvancedReports: false,
    hasPrioritySupport: false,
    features: [
      '1 station de lavage',
      'Jusqu’à 5 laveurs enregistrés',
      '1 gérant dédié',
      'Jusqu’à 4 baies de lavage',
      'Tickets illimités avec plaque CI',
      'Encaissement en espèces & suivi de caisse',
      'Checklist tâches urgentes & quotidiennes',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Professionnel',
    tagline: 'Inclut tout Starter + contrôle avancé multi-stations',
    priceMonthly: 25000,
    maxStations: 5,
    maxWashers: -1,
    maxManagers: 5,
    maxBays: -1,
    hasCommissions: true,
    hasInventory: true,
    hasFleetLoyalty: true,
    hasAdvancedReports: true,
    hasPrioritySupport: true,
    features: [
      'Tout le contenu de l’offre Starter',
      'Jusqu’à 5 stations simultanées',
      'Laveurs & baies illimités',
      'Jusqu’à 5 gérants avec suivi dédié',
      'Calcul auto des commissions laveurs',
      'Gestion des stocks & alertes produits',
      'Fidélité clients & comptes flottes (VTC)',
      'Rapports financiers détaillés & export CSV',
      'Support technique prioritaire',
    ],
  },
};

export const PLAN_LIST: PlanDefinition[] = [PLANS.free_trial, PLANS.starter, PLANS.pro];

export const VEHICLE_CATEGORIES: VehicleCategoryDefinition[] = [
  {
    id: 'moto',
    label: 'Moto / Tricycle',
    shortLabel: 'Moto',
    description: 'Deux-roues, motos de livraison et tricycles',
    multiplier: 0.4,
  },
  {
    id: 'berline',
    label: 'Berline / Citadine',
    shortLabel: 'Berline',
    description: 'Citadines, berlines classiques et véhicules compacts',
    multiplier: 1,
  },
  {
    id: 'suv',
    label: 'SUV / 4x4',
    shortLabel: 'SUV / 4x4',
    description: 'SUV, 4x4 urbains et tout-terrain',
    multiplier: 1.4,
  },
  {
    id: 'pickup',
    label: 'Pick-up',
    shortLabel: 'Pick-up',
    description: 'Véhicules utilitaires à cabine et benne',
    multiplier: 1.5,
  },
  {
    id: 'minibus',
    label: 'Mini-car / Minibus / Gbaka',
    shortLabel: 'Minibus',
    description: 'Minicars, minibus et véhicules de transport collectif',
    multiplier: 1.8,
  },
  {
    id: 'truck',
    label: 'Camion / Poids lourd',
    shortLabel: 'Camion',
    description: 'Camions, bennes et véhicules lourds',
    multiplier: 2.8,
  },
];

export const VEHICLE_TYPES: { id: VehicleType; label: string; multiplier: number }[] =
  VEHICLE_CATEGORIES.map(({ id, label, multiplier }) => ({ id, label, multiplier }));

export const WASH_FORMULAS: {
  id: WashFormulaId;
  name: string;
  description: string;
  basePrice: number; // FCFA for Berline
  estimatedMinutes: number;
}[] = [
  {
    id: 'exterieur',
    name: 'Lavage extérieur',
    description: 'Prélavage, shampoing carrosserie, jantes et rinçage haute pression',
    basePrice: 1500,
    estimatedMinutes: 20,
  },
  {
    id: 'complet',
    name: 'Lavage complet',
    description: 'Extérieur complet, aspiration habitacle, plastiques et vitres',
    basePrice: 3000,
    estimatedMinutes: 35,
  },
  {
    id: 'interieur',
    name: 'Intérieur profond',
    description: 'Aspiration, détachage sièges, désinfection et parfum habitacle',
    basePrice: 2500,
    estimatedMinutes: 30,
  },
  {
    id: 'premium',
    name: 'Premium & Polish',
    description: 'Complet + cire hydrophobe, brillant pneus et soin tableau de bord',
    basePrice: 5500,
    estimatedMinutes: 55,
  },
  {
    id: 'moteur',
    name: 'Lavage moteur',
    description: 'Dégraissage sécurisé compartiment moteur et séchage air comprimé',
    basePrice: 4000,
    estimatedMinutes: 35,
  },
];

// Temporary operating mode: collect payments in cash only.
export const CASH_ONLY_PAYMENTS = true;

export const PAYMENT_METHODS: { id: PaymentMethod; label: string; short: string; colorClass: string }[] = [
  { id: 'wave', label: 'Wave', short: 'Wave', colorClass: 'text-sky-700' },
  { id: 'orange_money', label: 'Orange Money', short: 'OM', colorClass: 'text-orange-700' },
  { id: 'mtn_momo', label: 'MTN MoMo', short: 'MTN', colorClass: 'text-amber-700' },
  { id: 'moov_money', label: 'Moov Money', short: 'Moov', colorClass: 'text-blue-700' },
  { id: 'cash', label: 'Espèces', short: 'Cash', colorClass: 'text-emerald-700' },
];

export function computeWashPrice(formulaId: WashFormulaId, vehicleType: VehicleType): number {
  const formula = WASH_FORMULAS.find((f) => f.id === formulaId) ?? WASH_FORMULAS[1]!;
  const vehicle = VEHICLE_TYPES.find((v) => v.id === vehicleType) ?? VEHICLE_TYPES[1]!;
  // Round to nearest 100 FCFA (standard Ivorian pricing)
  return Math.max(500, Math.round((formula.basePrice * vehicle.multiplier) / 100) * 100);
}
