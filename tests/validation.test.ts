import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  expenseSchema,
  fcfAmountSchema,
  isValidCiPhone,
  isValidPlate,
  normalizeCiPhone,
  normalizePlate,
  positiveFcfAmountSchema,
  pricingFormulaSchema,
  registerSchema,
  ticketSchema,
} from '../src/lib/validation/schemas.ts';

test('validation: CI phone numbers and plates normalize and validate accurately', () => {
  assert.equal(normalizeCiPhone('+225 07 12 34 56 78'), '0712345678');
  assert.equal(isValidCiPhone('+225 07 12 34 56 78'), true);
  assert.equal(isValidCiPhone('0501020304'), true);
  assert.equal(isValidCiPhone('12345'), false);
  assert.equal(isValidCiPhone('0012345678'), false);

  assert.equal(normalizePlate('  4821  ky  01 '), '4821 KY 01');
  assert.equal(isValidPlate('4821 KY 01'), true);
  assert.equal(isValidPlate('AB'), false);
  assert.equal(isValidPlate('123456'), false);
});

test('validation: FCFA amounts enforce finite non-negative integers with upper bound', () => {
  assert.equal(fcfAmountSchema.safeParse(0).success, true);
  assert.equal(fcfAmountSchema.safeParse('3500').success, true);
  assert.equal(fcfAmountSchema.safeParse(-100).success, false);
  assert.equal(fcfAmountSchema.safeParse(12.5).success, false);
  assert.equal(fcfAmountSchema.safeParse(Number.NaN).success, false);
  assert.equal(fcfAmountSchema.safeParse(200_000_000).success, false);

  assert.equal(positiveFcfAmountSchema.safeParse(0).success, false);
  assert.equal(positiveFcfAmountSchema.safeParse(500).success, true);
});

test('validation: registration only accepts the free trial', () => {
  const registration = {
    fullName: 'Awa Koffi',
    email: 'awa@example.ci',
    phone: '+225 07 12 34 56 78',
    password: 'secret123',
    confirmPassword: 'secret123',
    city: 'Abidjan',
  };

  assert.equal(registerSchema.safeParse({ ...registration, requestedPlan: 'free_trial' }).success, true);
  assert.equal(registerSchema.safeParse({ ...registration, requestedPlan: 'starter' }).success, false);
  assert.equal(registerSchema.safeParse({ ...registration, requestedPlan: 'pro' }).success, false);
});

test('validation: service categories are optional for legacy pricing and bounded for custom services', () => {
  const service = {
    formulaId: 'custom_detailing',
    name: 'Polissage carrosserie',
    description: 'Correction légère de peinture',
    basePrice: 20000,
    estimatedMinutes: 90,
    enabled: true,
    vehiclePrices: { berline: 20000, suv: 25000 },
  };
  assert.equal(pricingFormulaSchema.safeParse(service).success, true);
  assert.equal(pricingFormulaSchema.safeParse({ ...service, category: '' }).success, true);
  assert.equal(pricingFormulaSchema.safeParse({ ...service, category: 'Detailing' }).success, true);
  assert.equal(pricingFormulaSchema.safeParse({ ...service, category: 'x'.repeat(61) }).success, false);
});

test('validation: expense receipt URLs only allow HTTPS and ticket schema rejects bad plates', () => {
  const baseExpense = {
    label: 'Achat shampoing',
    amount: 5000,
    expenseDate: '2026-12-20',
    category: 'products' as const,
    paymentMethod: 'cash' as const,
  };
  assert.equal(expenseSchema.safeParse({ ...baseExpense, receiptUrl: 'https://example.com/recu.pdf' }).success, true);
  assert.equal(expenseSchema.safeParse({ ...baseExpense, receiptUrl: 'javascript:alert(1)' }).success, false);
  assert.equal(expenseSchema.safeParse({ ...baseExpense, receiptUrl: 'http://insecure.example.com/r.png' }).success, false);

  assert.equal(
    ticketSchema.safeParse({
      plateNumber: '4821 KY 01',
      vehicleType: 'berline',
      formulaId: 'complet',
      paymentMethod: 'cash',
      paid: false,
      washerIds: [],
    }).success,
    true
  );
  assert.equal(
    ticketSchema.safeParse({
      plateNumber: '',
      vehicleType: 'berline',
      formulaId: 'complet',
      paymentMethod: 'cash',
      paid: false,
      washerIds: [],
    }).success,
    true,
    'ticket can be created without a plate',
  );
  assert.equal(
    ticketSchema.safeParse({
      plateNumber: 'INVALID',
      vehicleType: 'berline',
      formulaId: 'complet',
      paymentMethod: 'cash',
      paid: false,
      washerIds: [],
    }).success,
    false
  );
});
