import type {
  CompatibilityStatus,
  ServiceDefinition,
  ServicePackage,
  ServicePricingMode,
  ServiceSupplement,
  ServiceTier,
  Station,
  StationEquipment,
  StationFormulaPricing,
  StationPricing,
  TicketServiceItem,
  TicketSupplementItem,
  VehicleCategoryDefinition,
  VehicleType,
  WashTicket,
} from '../types';
import { VEHICLE_TYPES } from '../constants';

export interface EquipmentAvailability {
  available: boolean;
  blockedBy: StationEquipment[];
  warnings: StationEquipment[];
}

export interface ServiceAvailability extends EquipmentAvailability {
  compatibilityStatus: CompatibilityStatus;
  compatible: boolean;
  includedInPackage: boolean;
  selectable: boolean;
  reason?: string;
}

export interface PackageAvailability extends EquipmentAvailability {
  compatible: boolean;
  selectable: boolean;
  missingServiceCount: number;
  reason?: string;
}

export interface PriceResolution {
  amount: number;
  isOnQuote: boolean;
  configured: boolean;
  pricingMode: ServicePricingMode;
}

/** Ensure every FCFA amount is a finite non-negative integer. */
export function toIntegerFcfa(value: number | undefined | null): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.round(value));
}

export function getServiceCompatibilityStatus(
  service: Pick<ServiceDefinition, 'compatibleVehicles' | 'compatibility'>,
  vehicleType: VehicleType
): CompatibilityStatus {
  const explicit = service.compatibility?.[vehicleType];
  if (explicit) return explicit;
  return service.compatibleVehicles.includes(vehicleType) ? 'yes' : 'no';
}

export function checkEquipmentAvailability(
  requiredIds: string[] = [],
  optionalIds: string[] = [],
  equipments: StationEquipment[] = []
): EquipmentAvailability {
  if (equipments.length === 0) {
    return { available: true, blockedBy: [], warnings: [] };
  }
  const byId = new Map(equipments.map((item) => [item.id, item]));
  const requiredSet = new Set(requiredIds);
  const blockedBy: StationEquipment[] = [];
  const seenBlocked = new Set<string>();
  for (const id of requiredIds) {
    if (seenBlocked.has(id)) continue;
    const equipment = byId.get(id);
    // If an equipment is tracked by the station and not operational (or quantity 0), block the service.
    if (equipment && (equipment.status !== 'operational' || equipment.quantity <= 0)) {
      seenBlocked.add(id);
      blockedBy.push(equipment);
    }
  }
  const warnings: StationEquipment[] = [];
  const seenWarning = new Set<string>();
  for (const id of optionalIds) {
    if (requiredSet.has(id) || seenWarning.has(id)) continue;
    const equipment = byId.get(id);
    if (equipment && (equipment.status !== 'operational' || equipment.quantity <= 0)) {
      seenWarning.add(id);
      warnings.push(equipment);
    }
  }
  return {
    available: blockedBy.length === 0,
    blockedBy,
    warnings,
  };
}

export function evaluateServiceAvailability(
  service: ServiceDefinition,
  vehicleType: VehicleType,
  equipments: StationEquipment[] = [],
  includedInPackageIds: ReadonlySet<string> = new Set()
): ServiceAvailability {
  const compatibilityStatus = getServiceCompatibilityStatus(service, vehicleType);
  const compatible = compatibilityStatus !== 'no';
  const includedInPackage = includedInPackageIds.has(service.id);
  const equipmentCheck = checkEquipmentAvailability(
    service.requiredEquipmentIds,
    service.optionalEquipmentIds,
    equipments
  );

  if (service.archived || !service.enabled) {
    return {
      ...equipmentCheck,
      compatibilityStatus,
      compatible,
      includedInPackage,
      selectable: false,
      reason: service.archived ? 'Prestation archivée' : 'Prestation désactivée',
    };
  }
  if (!compatible) {
    return {
      ...equipmentCheck,
      compatibilityStatus,
      compatible: false,
      includedInPackage,
      selectable: false,
      reason: 'Incompatible avec ce véhicule',
    };
  }
  if (includedInPackage) {
    return {
      ...equipmentCheck,
      compatibilityStatus,
      compatible: true,
      includedInPackage: true,
      selectable: false,
      reason: 'Déjà inclus dans le forfait',
    };
  }
  if (!equipmentCheck.available) {
    return {
      ...equipmentCheck,
      compatibilityStatus,
      compatible: true,
      includedInPackage: false,
      selectable: false,
      reason: `Équipement indisponible : ${equipmentCheck.blockedBy.map((e) => e.name).join(', ')}`,
    };
  }
  return {
    ...equipmentCheck,
    compatibilityStatus,
    compatible: true,
    includedInPackage: false,
    selectable: true,
  };
}

export function evaluatePackageAvailability(
  pkg: ServicePackage,
  vehicleType: VehicleType,
  services: ServiceDefinition[] = [],
  equipments: StationEquipment[] = []
): PackageAvailability {
  const compatible = pkg.compatibleVehicles.includes(vehicleType);
  const serviceById = new Map(services.map((service) => [service.id, service]));
  const requiredEquipmentIds = new Set<string>();
  const optionalEquipmentIds = new Set<string>();
  let missingServiceCount = 0;

  for (const serviceId of pkg.serviceIds) {
    const service = serviceById.get(serviceId);
    if (!service || service.archived) {
      missingServiceCount += 1;
      continue;
    }
    // Skip services incompatible with the selected vehicle (e.g. vacuum for Moto).
    if (getServiceCompatibilityStatus(service, vehicleType) === 'no') {
      continue;
    }
    for (const eqId of service.requiredEquipmentIds) requiredEquipmentIds.add(eqId);
    for (const eqId of service.optionalEquipmentIds ?? []) {
      if (!requiredEquipmentIds.has(eqId)) optionalEquipmentIds.add(eqId);
    }
  }

  const equipmentCheck = checkEquipmentAvailability(
    [...requiredEquipmentIds],
    [...optionalEquipmentIds],
    equipments
  );

  if (pkg.archived || !pkg.enabled) {
    return {
      ...equipmentCheck,
      compatible,
      selectable: false,
      missingServiceCount,
      reason: pkg.archived ? 'Forfait archivé' : 'Forfait désactivé',
    };
  }
  if (!compatible) {
    return {
      ...equipmentCheck,
      compatible: false,
      selectable: false,
      missingServiceCount,
      reason: 'Non disponible pour ce véhicule',
    };
  }
  if (!equipmentCheck.available) {
    return {
      ...equipmentCheck,
      compatible: true,
      selectable: false,
      missingServiceCount,
      reason: `Équipement indisponible : ${equipmentCheck.blockedBy.map((e) => e.name).join(', ')}`,
    };
  }
  return {
    ...equipmentCheck,
    compatible: true,
    selectable: true,
    missingServiceCount,
  };
}

export function resolveUnitPrice(
  item: Pick<ServiceDefinition, 'pricingMode' | 'basePrice' | 'vehiclePrices' | 'compatibility'> | Pick<ServicePackage, 'pricingMode' | 'basePrice' | 'vehiclePrices'>,
  vehicleType: VehicleType
): PriceResolution {
  const compatibility = 'compatibility' in item ? item.compatibility?.[vehicleType] : undefined;
  if (item.pricingMode === 'on_quote' || compatibility === 'on_quote') {
    return { amount: 0, isOnQuote: true, configured: false, pricingMode: 'on_quote' };
  }
  if (item.pricingMode === 'fixed' || item.pricingMode === 'by_quantity') {
    const amount = toIntegerFcfa(item.basePrice);
    return { amount, isOnQuote: false, configured: amount > 0, pricingMode: item.pricingMode };
  }
  // by_vehicle: prefer explicit per-vehicle price; never silently invent a multiplier when missing.
  const explicit = item.vehiclePrices?.[vehicleType];
  if (typeof explicit === 'number' && Number.isFinite(explicit)) {
    const amount = toIntegerFcfa(explicit);
    return { amount, isOnQuote: false, configured: amount > 0, pricingMode: 'by_vehicle' };
  }
  return { amount: 0, isOnQuote: false, configured: false, pricingMode: 'by_vehicle' };
}

export function resolveSupplementAmount(
  supplement: ServiceSupplement,
  vehicleType: VehicleType
): number {
  if (supplement.pricingMode === 'by_vehicle') {
    const explicit = supplement.vehicleAmounts?.[vehicleType];
    if (typeof explicit === 'number' && Number.isFinite(explicit)) {
      return toIntegerFcfa(explicit);
    }
  }
  return toIntegerFcfa(supplement.amount);
}

export function resolveLegacyFormulaPrice(
  formula: StationFormulaPricing,
  vehicleType: VehicleType,
  vehicleCategories?: VehicleCategoryDefinition[]
): number {
  const explicit = formula.vehiclePrices?.[vehicleType];
  if (typeof explicit === 'number' && Number.isFinite(explicit)) return toIntegerFcfa(explicit);
  const custom = vehicleCategories?.find((item) => item.id === vehicleType);
  const vehicle = custom ?? VEHICLE_TYPES.find((item) => item.id === vehicleType) ?? VEHICLE_TYPES[1]!;
  return Math.max(500, Math.round((formula.basePrice * vehicle.multiplier) / 100) * 100);
}

/** Return unique dependent services linked to a given station equipment ID. */
export function getServicesUsingEquipment(
  equipmentId: string,
  services: ServiceDefinition[] = []
): { required: ServiceDefinition[]; optional: ServiceDefinition[] } {
  return {
    required: services.filter((s) => !s.archived && s.requiredEquipmentIds.includes(equipmentId)),
    optional: services.filter((s) => !s.archived && (s.optionalEquipmentIds ?? []).includes(equipmentId)),
  };
}

export interface CalculateTicketInput {
  pricing: StationPricing;
  vehicleType: VehicleType;
  /** Either a v2 ServicePackage id OR a legacy StationFormulaPricing formulaId. */
  packageId?: string;
  formulaId?: string;
  packageQuotePrice?: number;
  addonIds?: string[];
  addonQuantities?: Record<string, number>;
  addonQuotes?: Record<string, number>;
  supplementIds?: string[];
  discountAmount?: number;
  billedAt?: string;
}

export interface CalculateTicketResult {
  ok: boolean;
  errors: string[];
  formulaId: string;
  formulaName: string;
  packageId?: string;
  packageTier?: ServiceTier;
  packageName?: string;
  subtotal: number;
  discountAmount: number;
  netTotal: number;
  estimatedMinutes: number;
  serviceItems: TicketServiceItem[];
  supplements: TicketSupplementItem[];
  includedServiceIds: string[];
}

/**
 * Pure server-like integer-FCFA calculation engine for ticket creation.
 * Validates compatibility, equipment availability, quote approvals, and prevents double billing.
 */
export function calculateTicketPricing(input: CalculateTicketInput): CalculateTicketResult {
  const errors: string[] = [];
  const billedAt = input.billedAt ?? new Date().toISOString();
  const services = input.pricing.services ?? [];
  const packages = input.pricing.packages ?? [];
  const equipments = input.pricing.equipments ?? [];
  const allSupplements = input.pricing.supplements ?? [];
  const serviceById = new Map(services.map((service) => [service.id, service]));

  const serviceItems: TicketServiceItem[] = [];
  const supplementItems: TicketSupplementItem[] = [];
  const includedSet = new Set<string>();

  let formulaId = input.formulaId ?? '';
  let formulaName = '';
  let packageId: string | undefined;
  let packageTier: ServiceTier | undefined;
  let packageName: string | undefined;
  let estimatedMinutes = 0;
  let subtotal = 0;

  const selectedPackage = input.packageId
    ? packages.find((pkg) => pkg.id === input.packageId)
    : undefined;

  if (input.packageId && !selectedPackage) {
    errors.push('Le forfait sélectionné est introuvable dans le catalogue de la station.');
  }

  if (selectedPackage) {
    const availability = evaluatePackageAvailability(selectedPackage, input.vehicleType, services, equipments);
    if (!availability.selectable) {
      errors.push(availability.reason ?? `Forfait « ${selectedPackage.name} » indisponible.`);
    }
    const priceInfo = resolveUnitPrice(selectedPackage, input.vehicleType);
    let unitPrice = priceInfo.amount;
    let quoteApproved = false;
    if (priceInfo.isOnQuote) {
      const approved = toIntegerFcfa(input.packageQuotePrice);
      if (approved <= 0) {
        errors.push(`Le forfait « ${selectedPackage.name} » est sur devis : saisissez un montant approuvé supérieur à 0 FCFA.`);
      } else {
        unitPrice = approved;
        quoteApproved = true;
      }
    } else if (!priceInfo.configured) {
      errors.push(`Le tarif du forfait « ${selectedPackage.name} » n’est pas configuré pour ce véhicule.`);
    }
    formulaId = selectedPackage.id;
    formulaName = selectedPackage.name;
    packageId = selectedPackage.id;
    packageTier = selectedPackage.tier;
    packageName = selectedPackage.name;
    estimatedMinutes += Math.max(0, Math.round(selectedPackage.estimatedMinutes));
    subtotal += unitPrice;

    serviceItems.push({
      id: `line_pkg_${selectedPackage.id}`,
      kind: 'package',
      serviceId: selectedPackage.id,
      name: selectedPackage.name,
      category: `Forfait ${selectedPackage.tier.toUpperCase()}`,
      description: selectedPackage.description,
      packageId: selectedPackage.id,
      tier: selectedPackage.tier,
      pricingMode: selectedPackage.pricingMode,
      unitPrice,
      quantity: 1,
      totalPrice: unitPrice,
      estimatedMinutes: Math.max(0, Math.round(selectedPackage.estimatedMinutes)),
      vehicleType: input.vehicleType,
      ...(quoteApproved ? { quoteApproved: true } : {}),
      billedAt,
    });

    // Record included services as 0 FCFA snapshot lines so receipts clearly show content without double billing.
    const seenIncluded = new Set<string>();
    for (const serviceId of selectedPackage.serviceIds) {
      if (seenIncluded.has(serviceId)) continue;
      seenIncluded.add(serviceId);
      const service = serviceById.get(serviceId);
      if (!service) continue;
      // Only include services applicable to the ticket's vehicle category (e.g. skip car interior lines on Moto receipts).
      if (getServiceCompatibilityStatus(service, input.vehicleType) === 'no') continue;
      includedSet.add(serviceId);
      serviceItems.push({
        id: `line_inc_${service.id}`,
        kind: 'included_service',
        serviceId: service.id,
        name: service.name,
        category: service.category,
        description: service.description,
        packageId: selectedPackage.id,
        tier: selectedPackage.tier,
        pricingMode: service.pricingMode,
        unitPrice: 0,
        quantity: 1,
        totalPrice: 0,
        estimatedMinutes: 0,
        vehicleType: input.vehicleType,
        includedInPackage: true,
        billedAt,
      });
    }
  } else if (input.formulaId) {
    const legacyFormula = input.pricing.formulas.find((item) => item.formulaId === input.formulaId);
    if (!legacyFormula || !legacyFormula.enabled) {
      errors.push('Activez une formule avec un prix supérieur à zéro avant de créer le ticket.');
    } else {
      const price = resolveLegacyFormulaPrice(legacyFormula, input.vehicleType, input.pricing.vehicleCategories);
      if (price <= 0) {
        errors.push(`Le tarif de la formule « ${legacyFormula.name} » doit être supérieur à zéro.`);
      }
      formulaId = legacyFormula.formulaId;
      formulaName = legacyFormula.name;
      estimatedMinutes += Math.max(0, Math.round(legacyFormula.estimatedMinutes));
      subtotal += price;
      for (const includedId of legacyFormula.includedServiceIds ?? []) {
        includedSet.add(includedId);
      }
      serviceItems.push({
        id: `line_fml_${legacyFormula.formulaId}`,
        kind: 'legacy_formula',
        serviceId: legacyFormula.formulaId,
        name: legacyFormula.name,
        category: legacyFormula.category ?? 'Lavage',
        description: legacyFormula.description,
        tier: legacyFormula.tier,
        pricingMode: legacyFormula.pricingMode ?? 'by_vehicle',
        unitPrice: price,
        quantity: 1,
        totalPrice: price,
        estimatedMinutes: Math.max(0, Math.round(legacyFormula.estimatedMinutes)),
        vehicleType: input.vehicleType,
        billedAt,
      });
    }
  } else {
    errors.push('Choisissez un forfait ou une formule avant de valider.');
  }

  // Add-ons: deduplicate, forbid included services, check compatibility & equipment.
  const seenAddons = new Set<string>();
  for (const addonId of input.addonIds ?? []) {
    if (seenAddons.has(addonId)) {
      errors.push(`Prestation en doublon détectée : ${addonId}.`);
      continue;
    }
    seenAddons.add(addonId);
    if (includedSet.has(addonId)) {
      // Never double-bill a service already included in the selected package.
      continue;
    }
    const service = serviceById.get(addonId);
    if (!service) {
      errors.push(`Option introuvable : ${addonId}.`);
      continue;
    }
    const availability = evaluateServiceAvailability(service, input.vehicleType, equipments, includedSet);
    if (!availability.selectable) {
      errors.push(`Option « ${service.name} » indisponible (${availability.reason ?? 'non autorisée'}).`);
      continue;
    }
    const quantity = service.pricingMode === 'by_quantity'
      ? Math.max(1, Math.min(100, Math.round(input.addonQuantities?.[addonId] ?? 1)))
      : 1;
    const priceInfo = resolveUnitPrice(service, input.vehicleType);
    let unitPrice = priceInfo.amount;
    let quoteApproved = false;
    if (priceInfo.isOnQuote) {
      const approved = toIntegerFcfa(input.addonQuotes?.[addonId]);
      if (approved <= 0) {
        errors.push(`L’option « ${service.name} » est sur devis : renseignez un montant approuvé.`);
        continue;
      }
      unitPrice = approved;
      quoteApproved = true;
    } else if (!priceInfo.configured) {
      errors.push(`Le prix de l’option « ${service.name} » n’est pas configuré pour ce véhicule.`);
      continue;
    }
    const totalPrice = unitPrice * quantity;
    subtotal += totalPrice;
    estimatedMinutes += Math.max(0, Math.round(service.estimatedMinutes)) * (service.pricingMode === 'by_quantity' ? 1 : 1);
    serviceItems.push({
      id: `line_add_${service.id}`,
      kind: 'addon',
      serviceId: service.id,
      name: service.name,
      category: service.category,
      description: service.description,
      ...(packageId ? { packageId } : {}),
      tier: service.recommendedTier,
      pricingMode: service.pricingMode,
      unitPrice,
      quantity,
      totalPrice,
      estimatedMinutes: Math.max(0, Math.round(service.estimatedMinutes)),
      vehicleType: input.vehicleType,
      ...(quoteApproved ? { quoteApproved: true } : {}),
      billedAt,
    });
  }

  // Supplements: deduplicate, check enabled, include as explicit visible lines.
  const seenSupplements = new Set<string>();
  for (const supId of input.supplementIds ?? []) {
    if (seenSupplements.has(supId)) continue;
    seenSupplements.add(supId);
    const supplement = allSupplements.find((item) => item.id === supId);
    if (!supplement || !supplement.enabled) continue;
    const amount = resolveSupplementAmount(supplement, input.vehicleType);
    if (amount <= 0) continue;
    subtotal += amount;
    supplementItems.push({
      id: `sup_${supplement.id}`,
      supplementId: supplement.id,
      name: supplement.name,
      amount,
      clientApproved: true,
    });
    serviceItems.push({
      id: `line_sup_${supplement.id}`,
      kind: 'supplement',
      serviceId: supplement.id,
      name: `Supplément · ${supplement.name}`,
      category: 'Supplément',
      description: supplement.description,
      pricingMode: supplement.pricingMode === 'by_vehicle' ? 'by_vehicle' : 'fixed',
      unitPrice: amount,
      quantity: 1,
      totalPrice: amount,
      estimatedMinutes: 0,
      vehicleType: input.vehicleType,
      billedAt,
    });
  }

  const discountAmount = Math.min(subtotal, toIntegerFcfa(input.discountAmount));
  const netTotal = Math.max(0, subtotal - discountAmount);

  if (subtotal <= 0 && errors.length === 0) {
    errors.push('Le montant total du ticket doit être supérieur à zéro.');
  }

  return {
    ok: errors.length === 0,
    errors,
    formulaId,
    formulaName,
    packageId,
    packageTier,
    packageName,
    subtotal,
    discountAmount,
    netTotal,
    estimatedMinutes: Math.max(5, estimatedMinutes),
    serviceItems,
    supplements: supplementItems,
    includedServiceIds: [...includedSet],
  };
}

/**
 * Compatibility adapter for receipts and exports:
 * returns immutable snapshot items when present, or synthesizes a single
 * legacy line item from older tickets without modifying historical prices.
 */
export function getTicketLineItems(ticket: WashTicket): TicketServiceItem[] {
  if (Array.isArray(ticket.serviceItems) && ticket.serviceItems.length > 0) {
    return ticket.serviceItems;
  }
  return [
    {
      id: `legacy_${ticket.id}`,
      kind: 'legacy_formula',
      serviceId: String(ticket.formulaId),
      name: ticket.formulaName,
      category: 'Formule',
      pricingMode: 'by_vehicle',
      unitPrice: toIntegerFcfa(ticket.price),
      quantity: 1,
      totalPrice: toIntegerFcfa(ticket.price),
      estimatedMinutes: toIntegerFcfa(ticket.estimatedMinutes),
      vehicleType: ticket.vehicleType,
      billedAt: ticket.createdAt,
    },
  ];
}

export function getTicketBalanceDue(ticket: WashTicket): number {
  const net = Math.max(0, toIntegerFcfa(ticket.price) - toIntegerFcfa(ticket.discountAmount));
  if (ticket.paid) return 0;
  const paid = toIntegerFcfa(ticket.amountPaid);
  return Math.max(0, net - paid);
}

export function getStationFallbackPrice(station: Station | undefined, formulaId: string, vehicleType: VehicleType): number {
  const packages = station?.pricing?.packages ?? [];
  const pkg = packages.find((item) => item.id === formulaId);
  if (pkg) return resolveUnitPrice(pkg, vehicleType).amount;
  const formula = station?.pricing?.formulas.find((item) => item.formulaId === formulaId);
  if (formula && formula.enabled) return resolveLegacyFormulaPrice(formula, vehicleType, station?.pricing?.vehicleCategories);
  return 0;
}
