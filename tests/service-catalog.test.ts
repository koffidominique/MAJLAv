import assert from 'node:assert/strict';
import test from 'node:test';
import { VEHICLE_CATEGORIES, VEHICLE_TYPES } from '../src/constants';
import {
  DEFAULT_EQUIPMENTS,
  DEFAULT_SUPPLEMENTS,
  GLOBAL_DEFAULT_PACKAGES,
  GLOBAL_DEFAULT_SERVICES,
  GLOBAL_SERVICE_CATEGORIES,
  computeCatalogUpdates,
  createDefaultGlobalCatalog,
  ensureStationCatalog,
  getStationServiceCategories,
  getStationServiceTypes,
  getStationVehicleCategories,
  importGlobalEquipmentsToStation,
  importGlobalServicesToStation,
  importGlobalSupplementsToStation,
  syncPricingCategories,
} from '../src/lib/serviceCatalog';
import {
  serviceCategoryDefinitionSchema,
  serviceTypeDefinitionSchema,
  ticketSchema,
  vehicleCategoryDefinitionSchema,
} from '../src/lib/validation/schemas';
import { validateGlobalCatalogSnapshot } from '../src/lib/globalCatalogStore';
import {
  calculateTicketPricing,
  checkEquipmentAvailability,
  evaluatePackageAvailability,
  evaluateServiceAvailability,
  getServicesUsingEquipment,
  getTicketBalanceDue,
  getTicketLineItems,
  resolveUnitPrice,
} from '../src/lib/pricingEngine';
import { buildReceiptMessage } from '../src/utils/p1';
import type { Station, WashTicket } from '../src/types';

function makeStation(id: string, name: string): Station {
  return {
    id,
    ownerId: 'owner_1',
    name,
    commune: 'Cocody',
    city: 'Abidjan',
    phone: '+225 07 00 00 00 00',
    openingHours: '07:00 - 19:00',
    managerName: 'Gérant',
    managerPhone: '+225 05 00 00 00 00',
    commissionRate: 20,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

test('vehicle categories include all 5 legacy categories plus truck', () => {
  const ids = VEHICLE_CATEGORIES.map((category) => category.id);
  for (const required of ['moto', 'berline', 'suv', 'pickup', 'minibus', 'truck'] as const) {
    assert.ok(ids.includes(required), `missing vehicle category ${required}`);
  }
  assert.equal(VEHICLE_TYPES.length, 6);
});

test('global reference catalog completeness', () => {
  assert.equal(GLOBAL_SERVICE_CATEGORIES.length, 12);
  assert.ok(GLOBAL_DEFAULT_SERVICES.length >= 65);
  assert.equal(GLOBAL_DEFAULT_PACKAGES.length, 3);
  assert.equal(DEFAULT_EQUIPMENTS.length, 10);
  assert.equal(DEFAULT_SUPPLEMENTS.length, 8);
  const truckBay = DEFAULT_EQUIPMENTS.find((eq) => eq.id === 'eq_truck_bay');
  assert.ok(truckBay);
  assert.equal(truckBay.status, 'unavailable');
  assert.equal(truckBay.quantity, 0);
});

test('multi-tenant isolation and non-destructive global catalog import', () => {
  const globalV1 = createDefaultGlobalCatalog();
  const stationA = ensureStationCatalog(makeStation('st_a', 'Station Alpha'), globalV1);
  const stationB = ensureStationCatalog(makeStation('st_b', 'Station Beta'), globalV1);

  // Customize a price in Station A only.
  const firstSvcA = stationA.services![0]!;
  firstSvcA.vehiclePrices.berline = 9900;

  const firstSvcB = stationB.services!.find((svc) => svc.id === firstSvcA.id)!;
  assert.notEqual(firstSvcB.vehiclePrices.berline, 9900);

  // Simulate global catalog v2 updating indicative price + adding a brand new service.
  const globalV2 = {
    ...globalV1,
    version: 2,
    services: [
      ...globalV1.services.map((svc) =>
        svc.id === firstSvcA.id
          ? { ...svc, sourceVersion: 2, vehiclePrices: { ...svc.vehiclePrices, berline: 3500 } }
          : svc
      ),
      {
        ...firstSvcA,
        id: 'svc_new_global_v2',
        name: 'Traitement antibactérien UV',
        sourceVersion: 2,
      },
    ],
  };

  const diff = computeCatalogUpdates(stationA, globalV2);
  assert.equal(diff.hasUpdates, true);
  assert.equal(diff.newServices.length, 1);
  assert.equal(diff.updatedServices.length, 1);

  const imported = importGlobalServicesToStation(
    stationA,
    globalV2,
    [firstSvcA.id, 'svc_new_global_v2'],
    { preserveLocalPrices: true }
  );

  // Station A keeps its custom 9900 FCFA price!
  const afterUpdate = imported.services!.find((svc) => svc.id === firstSvcA.id)!;
  assert.equal(afterUpdate.vehiclePrices.berline, 9900);
  assert.ok(imported.services!.some((svc) => svc.id === 'svc_new_global_v2'));
});

test('pricing engine handles modes, integer FCFA, discounts, and prevents double billing', () => {
  const pricing = ensureStationCatalog(makeStation('st_1', 'Station Test'));
  const standardPkg = pricing.packages!.find((pkg) => pkg.tier === 'standard')!;
  const includedId = standardPkg.serviceIds[0]!;

  // Pick a compatible addon not included in standard package.
  const extraAddon = pricing.services!.find(
    (svc) =>
      svc.enabled &&
      svc.pricingMode !== 'on_quote' &&
      !standardPkg.serviceIds.includes(svc.id) &&
      evaluateServiceAvailability(svc, 'berline', pricing.equipments ?? [], new Set(standardPkg.serviceIds)).selectable
  )!;

  const result = calculateTicketPricing({
    pricing,
    vehicleType: 'berline',
    packageId: standardPkg.id,
    addonIds: [includedId, extraAddon.id],
    supplementIds: [pricing.supplements![0]!.id],
    discountAmount: 500,
    billedAt: '2026-12-22T10:00:00.000Z',
  });

  assert.equal(result.ok, true);
  assert.equal(Number.isInteger(result.subtotal), true);
  assert.equal(Number.isInteger(result.netTotal), true);
  assert.equal(result.packageTier, 'standard');

  // Included service appears once with totalPrice === 0 (never double billed as an addon!).
  const includedLines = result.serviceItems.filter((item) => item.serviceId === includedId);
  assert.equal(includedLines.length, 1);
  assert.equal(includedLines[0]!.kind, 'included_service');
  assert.equal(includedLines[0]!.totalPrice, 0);

  // Addon appears as billable line.
  const addonLine = result.serviceItems.find((item) => item.kind === 'addon' && item.serviceId === extraAddon.id);
  assert.ok(addonLine);
  assert.equal(addonLine.totalPrice, resolveUnitPrice(extraAddon, 'berline').amount);
  assert.equal(result.netTotal, result.subtotal - 500);
});

test('on_quote services require explicit approved quote amount', () => {
  const pricing = ensureStationCatalog(makeStation('st_q', 'Station Devis'));
  const quoteSvc = pricing.services!.find(
    (svc) => svc.pricingMode === 'on_quote' && evaluateServiceAvailability(svc, 'suv', pricing.equipments ?? []).selectable
  )!;

  const blocked = calculateTicketPricing({
    pricing,
    vehicleType: 'suv',
    formulaId: pricing.formulas[0]!.formulaId,
    addonIds: [quoteSvc.id],
  });
  assert.equal(blocked.ok, false);

  const approved = calculateTicketPricing({
    pricing,
    vehicleType: 'suv',
    formulaId: pricing.formulas[0]!.formulaId,
    addonIds: [quoteSvc.id],
    addonQuotes: { [quoteSvc.id]: 15000 },
  });
  assert.equal(approved.ok, true);
  const quoteLine = approved.serviceItems.find((item) => item.serviceId === quoteSvc.id)!;
  assert.equal(quoteLine.totalPrice, 15000);
  assert.equal(quoteLine.quoteApproved, true);
});

test('equipment availability blocks required services and lists impacted services', () => {
  const pricing = ensureStationCatalog(makeStation('st_eq', 'Station Equipement'));
  const truckDeps = getServicesUsingEquipment('eq_truck_bay', pricing.services ?? []);
  assert.ok(truckDeps.required.length > 0);

  // eq_truck_bay starts unavailable with quantity 0.
  const blockedSvc = truckDeps.required[0]!;
  const avail = evaluateServiceAvailability(blockedSvc, 'truck', pricing.equipments ?? []);
  assert.equal(avail.selectable, false);
  assert.ok(avail.blockedBy.some((eq) => eq.id === 'eq_truck_bay'));

  // Package requiring unavailable equipment becomes non-selectable.
  const customPkg = {
    ...pricing.packages![0]!,
    id: 'pkg_truck_test',
    compatibleVehicles: ['truck' as const],
    serviceIds: [blockedSvc.id],
  };
  assert.equal(
    evaluatePackageAvailability(customPkg, 'truck', pricing.services ?? [], pricing.equipments ?? []).selectable,
    false
  );
});

test('legacy ticket compatibility adapter and receipt message preserve historical prices', () => {
  const station = makeStation('st_leg', 'Station Legacy');
  const legacyTicket: WashTicket = {
    id: 'tkt_old_1',
    ticketNumber: 'ST-001',
    stationId: station.id,
    plateNumber: '1234 AB 01',
    clientName: 'M. Koné',
    clientPhone: '+225 07 11 22 33 44',
    vehicleType: 'berline',
    formulaId: 'complet',
    formulaName: 'Lavage Complet',
    price: 3000,
    paymentMethod: 'cash',
    paid: false,
    amountPaid: 1000,
    status: 'waiting',
    washerIds: [],
    createdAt: '2026-06-01T08:00:00.000Z',
    estimatedMinutes: 30,
  };

  const items = getTicketLineItems(legacyTicket);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.totalPrice, 3000);
  assert.equal(getTicketBalanceDue(legacyTicket), 2000);

  const msg = buildReceiptMessage(legacyTicket, station);
  assert.ok(msg.includes('3'));
  assert.ok(msg.includes('Acompte versé'));
  assert.ok(msg.includes('Reste à payer'));
});

test('Phase 2 global catalog integrity: unique IDs, valid package refs, and equipment/supplement updates', () => {
  const catalog = createDefaultGlobalCatalog();
  assert.equal(validateGlobalCatalogSnapshot(catalog), null);

  const serviceIds = new Set(catalog.services.map((svc) => svc.id));
  for (const pkg of catalog.packages) {
    for (const refId of pkg.serviceIds) {
      assert.ok(serviceIds.has(refId), `package ${pkg.id} references unknown service ${refId}`);
    }
  }

  const station = ensureStationCatalog(makeStation('st_p2', 'Station P2'), catalog);
  const globalV2 = {
    ...catalog,
    version: 2,
    equipments: [
      ...catalog.equipments,
      { id: 'eq_ozone', sourceGlobalId: 'eq_ozone', name: 'Générateur d’ozone', description: 'Désinfection.', quantity: 0, status: 'unavailable' as const },
    ],
    supplements: [
      ...catalog.supplements,
      { id: 'sup_sable', name: 'Sable plage', pricingMode: 'fixed' as const, amount: 1500, enabled: true, requiresClientApproval: true },
    ],
  };

  const diff = computeCatalogUpdates(station, globalV2);
  assert.equal(diff.newEquipments.length, 1);
  assert.equal(diff.newSupplements.length, 1);

  const withEq = importGlobalEquipmentsToStation(station, globalV2, ['eq_ozone']);
  const withSup = importGlobalSupplementsToStation(withEq, globalV2, ['sup_sable']);
  assert.ok(withSup.equipments!.some((eq) => eq.id === 'eq_ozone'));
  assert.ok(withSup.supplements!.some((sup) => sup.id === 'sup_sable'));
});

test('included package services omit vehicle-incompatible items (e.g. car interior on Moto)', () => {
  const pricing = ensureStationCatalog(makeStation('st_moto', 'Station Moto'));
  const standardPkg = pricing.packages!.find((pkg) => pkg.tier === 'standard')!;
  const result = calculateTicketPricing({
    pricing,
    vehicleType: 'moto',
    packageId: standardPkg.id,
  });
  assert.equal(result.ok, true);
  assert.equal(result.serviceItems.some((item) => item.serviceId === 'svc_int_aspi_sieges'), false);
  assert.ok(result.serviceItems.some((item) => item.serviceId === 'svc_ext_simple'));
});

test('Phase 4 equipment rules: car-only breakdown does not block Moto package, optional warns only, duplicates skipped, qty 0 blocks', () => {
  const pricing = ensureStationCatalog(makeStation('st_eq_p4', 'Station Équipement'));
  const standardPkg = pricing.packages!.find((pkg) => pkg.tier === 'standard')!;
  const equipmentsWithBrokenVac = pricing.equipments!.map((eq) =>
    eq.id === 'eq_vac' ? { ...eq, status: 'maintenance' as const } : eq
  );

  // Berline Standard requires eq_vac (interior vacuum) -> blocked.
  const berlineCheck = evaluatePackageAvailability(standardPkg, 'berline', pricing.services, equipmentsWithBrokenVac);
  assert.equal(berlineCheck.selectable, false);
  assert.ok(berlineCheck.blockedBy.some((eq) => eq.id === 'eq_vac'));

  // Moto Standard skips car-only interior vacuum -> still selectable!
  const motoCheck = evaluatePackageAvailability(standardPkg, 'moto', pricing.services, equipmentsWithBrokenVac);
  assert.equal(motoCheck.selectable, true);
  assert.equal(motoCheck.blockedBy.length, 0);

  // Equipment present in both required and optional appears only in blockedBy, never duplicated in warnings.
  const dedup = checkEquipmentAvailability(['eq_vac'], ['eq_vac', 'eq_steam'], [
    { id: 'eq_vac', name: 'Aspirateur', description: '', quantity: 1, status: 'unavailable' },
    { id: 'eq_steam', name: 'Vapeur', description: '', quantity: 0, status: 'operational' },
  ]);
  assert.equal(dedup.available, false);
  assert.deepEqual(dedup.blockedBy.map((e) => e.id), ['eq_vac']);
  assert.deepEqual(dedup.warnings.map((e) => e.id), ['eq_steam']);
});

test('Phase 6 receipt message reflects vehicle category, approved quotes, partial/cancelled status, and notes', () => {
  const station = makeStation('st_rcpt_p6', 'Station Reçu');
  const baseTicket: WashTicket = {
    id: 'tkt_p6',
    ticketNumber: 'SR-600',
    stationId: station.id,
    plateNumber: '7788 AB 01',
    clientName: 'Transport Ivoire',
    clientPhone: '+225 07 00 00 00 01',
    vehicleType: 'truck',
    formulaId: 'pkg_prestige',
    formulaName: 'Forfait Prestige',
    packageId: 'pkg_prestige',
    packageName: 'Forfait Prestige',
    packageTier: 'prestige',
    price: 30000,
    amountPaid: 10000,
    paymentMethod: 'cash',
    paid: false,
    status: 'waiting',
    washerIds: [],
    notes: 'Attention au réservoir auxiliaire',
    createdAt: '2026-12-22T10:00:00.000Z',
    estimatedMinutes: 90,
    serviceItems: [
      {
        id: 'line_1',
        kind: 'package',
        serviceId: 'pkg_prestige',
        name: 'Forfait Prestige',
        category: 'Forfait PRESTIGE',
        pricingMode: 'on_quote',
        unitPrice: 30000,
        quantity: 1,
        totalPrice: 30000,
        estimatedMinutes: 90,
        vehicleType: 'truck',
        quoteApproved: true,
        billedAt: '2026-12-22T10:00:00.000Z',
      },
    ],
  };

  const partialMsg = buildReceiptMessage(baseTicket, station);
  assert.ok(partialMsg.includes('Poids lourd') || partialMsg.includes('Camion'));
  assert.ok(partialMsg.includes('(devis approuvé)'));
  assert.ok(partialMsg.includes('partiellement payé'));
  assert.ok(partialMsg.includes('Note : Attention au réservoir auxiliaire'));

  const cancelledMsg = buildReceiptMessage({ ...baseTicket, status: 'cancelled' }, station);
  assert.ok(cancelledMsg.includes('annulé'));
});

test('customizable vehicle categories, service types, and enriched service categories persist and calculate cleanly', () => {
  const station = makeStation('st_custom_tax', 'Station Detailing Custom');
  const pricing = ensureStationCatalog(station);

  // Defaults are populated cleanly
  const defaultVehicles = getStationVehicleCategories(pricing);
  assert.equal(defaultVehicles.length, 6);
  const defaultTypes = getStationServiceTypes(pricing, { includeDisabled: true });
  assert.ok(defaultTypes.length >= 8);
  const defaultCats = getStationServiceCategories(pricing);
  assert.ok(defaultCats.length >= 12);

  // Owner adds a custom vehicle category ("tricycle")
  const customVehicle = {
    id: 'tricycle',
    label: 'Tricycle / Moto-taxi',
    shortLabel: 'Tricycle',
    description: 'Triporteurs et taxis à trois roues.',
    multiplier: 0.75,
    baseType: 'moto' as const,
    color: 'amber',
    enabled: true,
    sortOrder: 6,
    isCustom: true,
  };
  assert.equal(vehicleCategoryDefinitionSchema.safeParse(customVehicle).success, true);

  // Owner adds a custom service type ("climatisation")
  const customType = {
    id: 'climatisation',
    name: 'Climatisation auto',
    description: 'Recharge gaz et désinfection circuit.',
    color: 'cyan',
    defaultPricingMode: 'fixed' as const,
    defaultEstimatedMinutes: 45,
    enabled: true,
    sortOrder: defaultTypes.length,
    isCustom: true,
  };
  assert.equal(serviceTypeDefinitionSchema.safeParse(customType).success, true);

  // Owner adds a custom enriched service category linked to customType
  const customCat = {
    id: 'recharge_clim',
    name: 'Recharge climatisation',
    description: 'Gaz R134a et contrôle fuite.',
    color: 'cyan',
    serviceTypeId: 'climatisation',
    enabled: true,
    sortOrder: defaultCats.length,
    isCustom: true,
  };
  assert.equal(serviceCategoryDefinitionSchema.safeParse(customCat).success, true);

  const customizedPricing = syncPricingCategories({
    ...pricing,
    vehicleCategories: [...defaultVehicles, customVehicle],
    serviceTypes: [...defaultTypes, customType],
    serviceCategories: [...defaultCats, customCat],
  });

  // Flat categories[] stays synchronized for backward compatibility
  assert.ok(customizedPricing.categories!.includes('Recharge climatisation'));

  // Ticket schema accepts custom vehicle category IDs
  assert.equal(
    ticketSchema.safeParse({
      plateNumber: '1234 AB 01',
      vehicleType: 'tricycle',
      formulaId: customizedPricing.formulas[0]!.formulaId,
      paymentMethod: 'cash',
      paid: false,
      washerIds: [],
    }).success,
    true
  );

  // Legacy formula resolves custom multiplier price cleanly
  const calc = calculateTicketPricing({
    pricing: customizedPricing,
    vehicleType: 'tricycle',
    formulaId: customizedPricing.formulas[0]!.formulaId,
  });
  assert.equal(calc.ok, true);
  assert.ok(calc.netTotal > 0);

  // Receipt message renders the owner's custom vehicle label
  const receiptTicket: WashTicket = {
    id: 'tkt_custom_veh',
    ticketNumber: 'SC-001',
    stationId: station.id,
    plateNumber: '4567 CD 01',
    clientName: 'Client Tricycle',
    clientPhone: '+225 07 00 00 00 00',
    vehicleType: 'tricycle',
    formulaId: customizedPricing.formulas[0]!.formulaId,
    formulaName: customizedPricing.formulas[0]!.name,
    price: calc.netTotal,
    paymentMethod: 'cash',
    paid: true,
    status: 'completed',
    washerIds: [],
    createdAt: '2026-12-26T10:00:00.000Z',
    estimatedMinutes: 20,
  };
  const msg = buildReceiptMessage(receiptTicket, { ...station, pricing: customizedPricing });
  assert.ok(msg.includes('Tricycle / Moto-taxi'));
});



