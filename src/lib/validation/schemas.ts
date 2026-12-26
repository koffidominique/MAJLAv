import { z } from 'zod';

export const CI_PHONE_MESSAGE = 'Saisissez un numéro ivoirien valide, par exemple +225 07 00 00 00 00.';
export const PLATE_MESSAGE = 'Saisissez une plaque CI valide (lettres et chiffres).';
export const FCFA_MESSAGE = 'Saisissez un montant entier en FCFA, positif ou nul.';

export function normalizeCiPhone(value: string): string {
  let digits = value.replace(/\D/g, '');
  if (digits.length === 13 && digits.startsWith('225')) digits = digits.slice(3);
  return digits;
}

export function isValidCiPhone(value: string): boolean {
  const clean = value.trim();
  if (!clean || !/^[+0-9\s().-]+$/.test(clean)) return false;
  return /^0[1-9]\d{8}$/.test(normalizeCiPhone(clean));
}

/** Use a fallback only for an empty or country-code-only optional phone field. */
export function withCiPhoneFallback(value: string, fallback: string): string {
  const clean = value.trim();
  return !clean || clean === '+225' ? fallback.trim() : clean;
}

export function normalizePlate(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, ' ');
}

export function plateKey(value: string): string {
  return normalizePlate(value).replace(/[^A-Z0-9]/g, '');
}

export function isValidPlate(value: string): boolean {
  const key = plateKey(value);
  return key.length >= 4
    && key.length <= 20
    && /^[A-Z0-9]+$/.test(key)
    && /[A-Z]/.test(key)
    && /\d/.test(key);
}

export const ciPhoneSchema = z.string()
  .trim()
  .min(1, 'Le téléphone est requis.')
  .refine(isValidCiPhone, CI_PHONE_MESSAGE);

export const optionalCiPhoneSchema = z.string()
  .trim()
  .refine(
    (value) => value === '' || isValidCiPhone(value),
    CI_PHONE_MESSAGE
  )
  .optional();

export const plateSchema = z.string()
  .trim()
  .min(3, PLATE_MESSAGE)
  .max(30, 'La plaque est trop longue.')
  .refine(isValidPlate, PLATE_MESSAGE);

export const emailSchema = z.string()
  .trim()
  .toLowerCase()
  .max(254, 'L’adresse e-mail est trop longue.')
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Saisissez une adresse e-mail valide.');

export const passwordSchema = z.string()
  .min(6, 'Le mot de passe doit contenir au moins 6 caractères.')
  .max(128, 'Le mot de passe est trop long.')
  .refine((value) => value.trim().length > 0, 'Le mot de passe ne peut pas être vide.');

const fcfInputSchema = z.custom<number | string>(
  (value) => typeof value === 'number'
    || (typeof value === 'string' && value.trim().length > 0),
  FCFA_MESSAGE
);

export const fcfAmountSchema = fcfInputSchema
  .transform((value) => Number(value))
  .pipe(
    z.number()
      .finite(FCFA_MESSAGE)
      .int(FCFA_MESSAGE)
      .min(0, FCFA_MESSAGE)
      .max(100_000_000, 'Le montant dépasse la limite autorisée.')
  );

export const positiveFcfAmountSchema = fcfAmountSchema.refine((value) => value > 0, 'Le montant doit être supérieur à zéro.');

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Le mot de passe est requis.'),
});

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Le nom complet est requis.').max(100),
  email: emailSchema,
  phone: ciPhoneSchema,
  password: passwordSchema,
  confirmPassword: z.string(),
  city: z.string().trim().min(2, 'La ville est requise.').max(100),
  requestedPlan: z.enum(['free_trial', 'starter', 'pro']),
}).refine((value) => value.password === value.confirmPassword, {
  message: 'Les deux mots de passe ne correspondent pas.',
  path: ['confirmPassword'],
});

export const profileSchema = z.object({
  fullName: z.string().trim().min(2, 'Le nom complet doit contenir au moins 2 caractères.').max(100),
  phone: ciPhoneSchema,
  city: z.string().trim().min(2, 'La ville est requise.').max(100),
});

export const passwordChangeSchema = z.object({
  password: passwordSchema,
  confirmation: passwordSchema,
}).refine((value) => value.password === value.confirmation, {
  message: 'Les mots de passe ne correspondent pas.',
  path: ['confirmation'],
});

export const stationContactSchema = z.object({
  name: z.string().trim().min(2, 'Le nom de la station est requis.').max(100),
  city: z.string().trim().min(2, 'La ville est requise.').max(100),
  commune: z.string().trim().min(2, 'La commune est requise.').max(100),
  phone: ciPhoneSchema,
});

export const stationSchema = z.object({
  name: z.string().trim().min(2, 'Le nom de la station est requis.').max(100),
  city: z.string().trim().min(2, 'La ville est requise.').max(100),
  commune: z.string().trim().min(2, 'La commune est requise.').max(100),
  phone: ciPhoneSchema,
  openingHours: z.string().trim().min(1, 'Les horaires sont requis.').max(80),
  managerName: z.string().trim().min(2, 'Le nom du gérant est requis.').max(100),
  managerPhone: ciPhoneSchema,
  commissionRate: z.coerce.number().finite().min(0).max(60),
});

export const vehicleTypeSchema = z.string()
  .trim()
  .min(2, 'Sélectionnez un type de véhicule valide.')
  .max(40, 'L’identifiant de catégorie véhicule est trop long.')
  .regex(/^[a-z0-9][a-z0-9_-]{1,39}$/, 'Utilisez uniquement des lettres minuscules, chiffres, tirets ou underscores.');
export const servicePricingModeSchema = z.enum(['fixed', 'by_vehicle', 'by_quantity', 'on_quote']);
export const serviceTierSchema = z.enum(['standard', 'premium', 'prestige', 'custom']);
export const equipmentStatusSchema = z.enum(['operational', 'unavailable', 'maintenance']);
export const compatibilityStatusSchema = z.enum(['yes', 'conditional', 'on_quote', 'no']);
export const vehicleDirtLevelSchema = z.enum(['leger', 'normal', 'sale', 'tres_sale']);

export const vehiclePricesMapSchema = z.record(z.string(), fcfAmountSchema.optional());

export const vehicleCategoryDefinitionSchema = z.object({
  id: vehicleTypeSchema,
  label: z.string().trim().min(2, 'Le libellé doit contenir au moins 2 caractères.').max(60),
  shortLabel: z.string().trim().min(1, 'Le libellé court est requis.').max(24),
  description: z.string().trim().max(240),
  multiplier: z.coerce.number().finite().min(0.1, 'Le coefficient doit être supérieur à 0,1.').max(20, 'Le coefficient dépasse la limite.'),
  color: z.string().trim().max(32).optional(),
  baseType: z.enum(['berline', 'suv', 'pickup', 'moto', 'minibus', 'truck']).optional(),
  enabled: z.boolean().optional(),
  sortOrder: z.coerce.number().int().min(0).max(999).optional(),
  isCustom: z.boolean().optional(),
});

export const serviceTypeDefinitionSchema = z.object({
  id: z.string().trim().min(2).max(60).regex(/^[a-z0-9][a-z0-9_-]{1,59}$/, 'Identifiant de type invalide.'),
  name: z.string().trim().min(2, 'Le nom du type doit contenir au moins 2 caractères.').max(60),
  description: z.string().trim().max(240).optional(),
  color: z.string().trim().min(1).max(32),
  defaultPricingMode: servicePricingModeSchema,
  defaultEstimatedMinutes: z.coerce.number().int().min(5).max(1440),
  enabled: z.boolean(),
  sortOrder: z.coerce.number().int().min(0).max(999),
  isCustom: z.boolean().optional(),
});

export const serviceCategoryDefinitionSchema = z.object({
  id: z.string().trim().min(2).max(60).regex(/^[a-z0-9][a-z0-9_-]{1,59}$/, 'Identifiant de catégorie invalide.'),
  name: z.string().trim().min(2, 'Le nom de la catégorie doit contenir au moins 2 caractères.').max(60),
  description: z.string().trim().max(240).optional(),
  color: z.string().trim().min(1).max(32),
  serviceTypeId: z.string().trim().max(60).optional(),
  enabled: z.boolean(),
  sortOrder: z.coerce.number().int().min(0).max(999),
  isCustom: z.boolean().optional(),
});

export const vehicleMetaSchema = z.object({
  brand: z.string().trim().max(60).optional(),
  model: z.string().trim().max(60).optional(),
  bodyType: z.string().trim().max(60).optional(),
  size: z.enum(['compact', 'standard', 'large', 'heavy']).optional(),
  seatCount: z.coerce.number().int().min(1).max(120).optional(),
  specialNotes: z.string().trim().max(240).optional(),
  dirtLevel: vehicleDirtLevelSchema.optional(),
}).optional();

export const serviceDefinitionSchema = z.object({
  id: z.string().trim().min(1).max(120),
  sourceGlobalId: z.string().trim().max(120).optional(),
  sourceVersion: z.coerce.number().int().positive().optional(),
  name: z.string().trim().min(2, 'Le nom de la prestation est requis.').max(120),
  category: z.string().trim().min(1, 'La catégorie est requise.').max(60),
  serviceTypeId: z.string().trim().max(60).optional(),
  description: z.string().trim().max(500),
  compatibleVehicles: z.array(vehicleTypeSchema).min(1, 'Sélectionnez au moins un type de véhicule.'),
  compatibility: z.record(z.string(), compatibilityStatusSchema.optional()).optional(),
  recommendedTier: serviceTierSchema,
  estimatedMinutes: z.coerce.number().int().min(5).max(1440),
  pricingMode: servicePricingModeSchema,
  basePrice: fcfAmountSchema,
  vehiclePrices: vehiclePricesMapSchema,
  unitLabel: z.string().trim().max(40).optional(),
  indicativePrice: fcfAmountSchema.optional(),
  requiredEquipmentIds: z.array(z.string().trim().min(1).max(120)),
  optionalEquipmentIds: z.array(z.string().trim().min(1).max(120)).optional(),
  instructions: z.string().trim().max(500).optional(),
  enabled: z.boolean(),
  archived: z.boolean().optional(),
  isAddon: z.boolean().optional(),
  updatedAt: z.string().optional(),
});

export const servicePackageSchema = z.object({
  id: z.string().trim().min(1).max(120),
  sourceGlobalId: z.string().trim().max(120).optional(),
  sourceVersion: z.coerce.number().int().positive().optional(),
  name: z.string().trim().min(2, 'Le nom du forfait est requis.').max(100),
  tier: serviceTierSchema,
  serviceTypeId: z.string().trim().max(60).optional(),
  description: z.string().trim().max(500),
  serviceIds: z.array(z.string().trim().min(1).max(120)),
  compatibleVehicles: z.array(vehicleTypeSchema).min(1, 'Sélectionnez au moins un type de véhicule.'),
  pricingMode: servicePricingModeSchema,
  basePrice: fcfAmountSchema,
  vehiclePrices: vehiclePricesMapSchema,
  estimatedMinutes: z.coerce.number().int().min(5).max(1440),
  enabled: z.boolean(),
  archived: z.boolean().optional(),
  updatedAt: z.string().optional(),
});

export const serviceSupplementSchema = z.object({
  id: z.string().trim().min(1).max(120),
  name: z.string().trim().min(2, 'Le nom du supplément est requis.').max(100),
  description: z.string().trim().max(300).optional(),
  pricingMode: z.enum(['fixed', 'by_vehicle']),
  amount: fcfAmountSchema,
  vehicleAmounts: vehiclePricesMapSchema.optional(),
  enabled: z.boolean(),
  requiresClientApproval: z.boolean(),
});

export const stationEquipmentSchema = z.object({
  id: z.string().trim().min(1).max(120),
  sourceGlobalId: z.string().trim().max(120).optional(),
  name: z.string().trim().min(2, 'Le nom de l’équipement est requis.').max(100),
  description: z.string().trim().max(400),
  quantity: z.coerce.number().int().min(0).max(1000),
  status: equipmentStatusSchema,
  notes: z.string().trim().max(300).optional(),
  updatedAt: z.string().optional(),
});

export const ticketSchema = z.object({
  // A ticket can be opened before the vehicle plate is available.
  plateNumber: z.string().trim().max(30, 'La plaque est trop longue.').refine(
    (value) => value === '' || isValidPlate(value),
    PLATE_MESSAGE
  ),
  clientName: z.string().trim().max(80).optional(),
  clientPhone: optionalCiPhoneSchema,
  vehicleType: vehicleTypeSchema,
  formulaId: z.string().trim().min(1, 'Choisissez une formule ou un forfait.'),
  paymentMethod: z.enum(['cash', 'wave', 'orange_money', 'mtn_momo', 'moov_money']),
  paid: z.boolean(),
  bayId: z.string().optional(),
  washerIds: z.array(z.string()),
  notes: z.string().trim().max(500).optional(),
  vehicleMeta: vehicleMetaSchema,
  packageId: z.string().trim().max(120).optional(),
  addonIds: z.array(z.string().trim().min(1).max(120)).optional(),
  addonQuantities: z.record(z.string(), z.coerce.number().int().min(1).max(100)).optional(),
  addonQuotes: z.record(z.string(), fcfAmountSchema).optional(),
  supplementIds: z.array(z.string().trim().min(1).max(120)).optional(),
  packageQuotePrice: fcfAmountSchema.optional(),
  discountAmount: fcfAmountSchema.optional(),
  amountPaid: fcfAmountSchema.optional(),
});

const optionalReceiptUrlSchema = z.string()
  .trim()
  .max(2048, 'Le lien du justificatif est trop long.')
  .refine((value) => {
    if (!value) return true;
    try {
      return new URL(value).protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Le justificatif doit être une URL HTTPS valide.')
  .transform((value) => value || undefined)
  .optional();

export const expenseSchema = z.object({
  label: z.string().trim().min(2, 'Le libellé est requis.').max(120),
  amount: positiveFcfAmountSchema,
  expenseDate: z.string().min(1, 'La date est requise.'),
  category: z.enum(['water', 'electricity_cie', 'electricity_sodeci', 'products', 'repairs', 'washer_advance', 'other']),
  paymentMethod: z.enum(['cash', 'wave', 'orange_money', 'mtn_momo', 'moov_money']),
  washerId: z.string().optional(),
  receiptUrl: optionalReceiptUrlSchema,
});

export const washerSchema = z.object({
  fullName: z.string().trim().min(2, 'Le nom du laveur est requis.').max(100),
  phone: ciPhoneSchema,
  specialty: z.string().trim().max(100).optional(),
  commissionPercent: z.coerce.number().finite().min(0).max(100),
});

export const baySchema = z.object({
  number: z.coerce.number().int().positive(),
  name: z.string().trim().min(2, 'Le nom de la baie est requis.').max(80),
  type: z.enum(['standard', 'haute_pression', 'finition', 'moteur']),
  estimatedMinutes: z.coerce.number().int().min(1).max(600),
});

export const loyaltyClientSchema = z.object({
  plateNumber: plateSchema,
  name: z.string().trim().max(80).optional(),
  phone: optionalCiPhoneSchema,
  company: z.string().trim().max(80).optional(),
  initialWashes: z.coerce.number().int().min(0).max(20),
});

export const pricingFormulaSchema = z.object({
  formulaId: z.string().trim().min(1),
  category: z.string().trim().max(60).optional(),
  name: z.string().trim().min(1, 'Le nom de la prestation est requis.').max(100),
  description: z.string().trim().max(500).optional(),
  basePrice: fcfAmountSchema,
  estimatedMinutes: z.coerce.number().int().min(5).max(1440),
  enabled: z.boolean(),
  vehiclePrices: vehiclePricesMapSchema.optional(),
  tier: serviceTierSchema.optional(),
  pricingMode: servicePricingModeSchema.optional(),
  compatibleVehicles: z.array(vehicleTypeSchema).optional(),
  includedServiceIds: z.array(z.string()).optional(),
  requiredEquipmentIds: z.array(z.string()).optional(),
});

export const inventoryItemSchema = z.object({
  name: z.string().trim().min(2, 'Le nom du produit est requis.').max(100),
  category: z.enum(['shampoing', 'cire', 'interieur', 'materiel']),
  quantity: z.coerce.number().int().min(0),
  unit: z.string().trim().min(1, 'L’unité est requise.').max(40),
  minThreshold: z.coerce.number().int().min(0).optional(),
  unitCost: fcfAmountSchema.optional(),
  supplierName: z.string().trim().max(120).optional(),
  supplierPhone: optionalCiPhoneSchema,
  supplierEmail: z.union([z.literal(''), emailSchema]).optional(),
  supplierAddress: z.string().trim().max(240).optional(),
  reorderQuantity: z.coerce.number().int().min(0).max(100_000).optional(),
});

export const taskSchema = z.object({
  title: z.string().trim().min(2, 'Le titre de la tâche est requis.').max(120),
  kind: z.enum(['urgent', 'routine']),
});

export const supportMessageSchema = z.object({
  subject: z.string().trim().min(2, 'Le sujet est requis.').max(120).optional(),
  body: z.string().trim().min(2, 'Le message est requis.').max(1000),
  priority: z.enum(['urgent', 'normal']).optional(),
});

export const supportTicketSchema = supportMessageSchema.extend({
  subject: z.string().trim().min(2, 'Le sujet est requis.').max(120),
  priority: z.enum(['urgent', 'normal']),
});

export const managerInviteSchema = z.object({
  email: emailSchema,
  role: z.enum(['manager', 'cashier']),
  permissions: z.object({
    canDeleteTickets: z.boolean(),
    canViewProfit: z.boolean(),
    canManagePricing: z.boolean(),
    canCloseCash: z.boolean(),
    canManageTeam: z.boolean(),
    canAccessCash: z.boolean().optional(),
    canCollectPayments: z.boolean().optional(),
    canApplyDiscounts: z.boolean().optional(),
  }),
});

export const onboardingSchema = z.object({
  station: stationSchema,
  bays: z.array(baySchema).min(1, 'Au moins une baie est requise.').max(100),
  washers: z.array(washerSchema).max(100),
  payment: z.object({
    requestedPlan: z.enum(['free_trial', 'starter', 'pro']),
    paymentMethod: z.enum(['cash', 'wave', 'orange_money', 'mtn_momo', 'moov_money']),
    paymentReference: z.string().trim().min(1, 'La référence de paiement est requise.').max(120),
  }).optional(),
});

export const fleetAccountSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, 'Le nom de la société est requis.').max(120),
  contactName: z.string().trim().min(2, 'Le nom du contact est requis.').max(100),
  phone: ciPhoneSchema,
  email: z.union([z.literal(''), emailSchema]).optional(),
  plates: z.string()
    .trim()
    .min(1, 'Au moins une plaque est requise.')
    .max(1_000)
    .refine(
      (value) => value.split(',').map((plate) => plate.trim()).filter(Boolean).every((plate) => plateSchema.safeParse(plate).success),
      'Une ou plusieurs plaques CI sont invalides.'
    ),
  monthlyAmount: fcfAmountSchema,
  billingDay: z.coerce.number().int().min(1).max(28),
});

export const formSchemas = {
  login: loginSchema,
  register: registerSchema,
  profile: profileSchema,
  passwordChange: passwordChangeSchema,
  station: stationSchema,
  stationContact: stationContactSchema,
  inventoryItem: inventoryItemSchema,
  task: taskSchema,
  supportMessage: supportMessageSchema,
  supportTicket: supportTicketSchema,
  ticket: ticketSchema,
  expense: expenseSchema,
  washer: washerSchema,
  bay: baySchema,
  loyaltyClient: loyaltyClientSchema,
  pricingFormula: pricingFormulaSchema,
  serviceDefinition: serviceDefinitionSchema,
  servicePackage: servicePackageSchema,
  serviceSupplement: serviceSupplementSchema,
  stationEquipment: stationEquipmentSchema,
  managerInvite: managerInviteSchema,
  onboarding: onboardingSchema,
  fleetAccount: fleetAccountSchema,
} as const;

export type LoginValues = z.infer<typeof loginSchema>;
export type RegisterValues = z.infer<typeof registerSchema>;
export type ProfileValues = z.infer<typeof profileSchema>;
export type PasswordChangeValues = z.infer<typeof passwordChangeSchema>;
export type StationValues = z.infer<typeof stationSchema>;
export type StationContactValues = z.infer<typeof stationContactSchema>;
export type InventoryItemValues = z.infer<typeof inventoryItemSchema>;
export type TaskValues = z.infer<typeof taskSchema>;
export type SupportMessageValues = z.infer<typeof supportMessageSchema>;
export type SupportTicketValues = z.infer<typeof supportTicketSchema>;
export type TicketValues = z.infer<typeof ticketSchema>;
export type ExpenseValues = z.infer<typeof expenseSchema>;
export type WasherValues = z.infer<typeof washerSchema>;
export type BayValues = z.infer<typeof baySchema>;
export type LoyaltyClientValues = z.infer<typeof loyaltyClientSchema>;
export type PricingFormulaValues = z.infer<typeof pricingFormulaSchema>;
export type ManagerInviteValues = z.infer<typeof managerInviteSchema>;
export type OnboardingValues = z.infer<typeof onboardingSchema>;
export type FleetAccountValues = z.infer<typeof fleetAccountSchema>;
