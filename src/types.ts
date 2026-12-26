export type UserRole = 'super_admin' | 'owner' | 'manager' | 'cashier';

export type PlanId = 'free_trial' | 'starter' | 'pro';

export type AccountStatus = 'active' | 'pending_approval' | 'suspended' | 'expired';

export type PaymentMethod = 'cash' | 'wave' | 'orange_money' | 'mtn_momo' | 'moov_money';

export type BaseVehicleType = 'berline' | 'suv' | 'pickup' | 'moto' | 'minibus' | 'truck';

// The six built-in categories remain available; stations can also define custom
// vehicle categories in their station pricing JSON catalog.
export type VehicleType = BaseVehicleType | (string & {});

export type VehicleDirtLevel = 'leger' | 'normal' | 'sale' | 'tres_sale';

export type ServicePricingMode = 'fixed' | 'by_vehicle' | 'by_quantity' | 'on_quote';

export type ServiceTier = 'standard' | 'premium' | 'prestige' | 'custom';

export type EquipmentStatus = 'operational' | 'unavailable' | 'maintenance';

export type CompatibilityStatus = 'yes' | 'conditional' | 'on_quote' | 'no';

export interface VehicleCategoryDefinition {
  id: VehicleType;
  label: string;
  shortLabel: string;
  description: string;
  /** Indicative legacy multiplier retained solely for backwards compatibility with older formula defaults. */
  multiplier: number;
  /** Optional accent color key (e.g. 'sky', 'emerald') for badges and selectors. */
  color?: string;
  /** Optional parent built-in vehicle type for pricing/compatibility reference. */
  baseType?: BaseVehicleType;
  /** Whether the category is active and shown in ticket creation and pricing matrices. Defaults to true. */
  enabled?: boolean;
  /** Display order within station selectors and matrices. */
  sortOrder?: number;
  /** True when created by the station owner rather than one of the 6 defaults. */
  isCustom?: boolean;
}

export interface ServiceTypeDefinition {
  id: string;
  name: string;
  description?: string;
  color: string;
  defaultPricingMode: ServicePricingMode;
  defaultEstimatedMinutes: number;
  enabled: boolean;
  sortOrder: number;
  isCustom?: boolean;
}

export interface ServiceCategoryDefinition {
  id: string;
  name: string;
  description?: string;
  color: string;
  /** Optional default service type assigned to new services created under this category. */
  serviceTypeId?: string;
  enabled: boolean;
  sortOrder: number;
  isCustom?: boolean;
}

export interface VehicleMetadata {
  brand?: string;
  model?: string;
  bodyType?: string;
  size?: 'compact' | 'standard' | 'large' | 'heavy';
  seatCount?: number;
  specialNotes?: string;
  dirtLevel?: VehicleDirtLevel;
}

// The five original formulas remain available; stations can also define their
// own formula IDs in the station pricing JSON catalog.
export type WashFormulaId = 'exterieur' | 'complet' | 'interieur' | 'premium' | 'moteur' | (string & {});

export type TicketStatus = 'waiting' | 'washing' | 'drying' | 'ready' | 'completed' | 'cancelled';

export type BayStatus = 'available' | 'occupied' | 'drying' | 'maintenance';

export type TaskKind = 'urgent' | 'routine';

export type SupportStatus = 'open' | 'in_progress' | 'resolved';

export type SupportPriority = 'urgent' | 'normal';

export type SubscriptionRequestStatus = 'pending' | 'approved' | 'rejected';

export type ExpenseCategory =
  | 'water'
  | 'electricity_cie'
  | 'electricity_sodeci'
  | 'products'
  | 'repairs'
  | 'washer_advance'
  | 'other';

export type CashSessionStatus = 'open' | 'closed';
export type PayrollStatus = 'pending' | 'paid';
export type ManagerInviteStatus = 'pending' | 'accepted' | 'revoked';

export type AuditAction =
  | 'ticket_created'
  | 'ticket_cancelled'
  | 'ticket_status_changed'
  | 'ticket_paid'
  | 'ticket_price_changed'
  | 'ticket_discount'
  | 'pricing_changed'
  | 'branding_changed'
  | 'team_permissions_changed'
  | 'fleet_invoice_issued'
  | 'fleet_invoice_paid'
  | 'cash_request_pending'
  | 'cash_webmaster_notified'
  | 'cash_payment_confirmed'
  | 'cash_request_rejected'
  | 'cash_reference_issued'
  | 'cash_reference_revealed'
  | 'cash_reference_transmitted'
  | 'cash_reference_revoked'
  | 'cash_reference_attempt'
  | 'cash_reference_failed'
  | 'cash_reference_expired'
  | 'cash_subscription_activated';

export interface AuditEntry {
  id: string;
  localId?: string;
  /** Undefined for network-level subscription and cash events. */
  stationId?: string;
  ticketId?: string;
  actorId: string;
  actorName: string;
  action: AuditAction;
  label: string;
  field?: string;
  oldValue?: string | number;
  newValue?: string | number;
  reason?: string;
  amount?: number;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt?: string;
}

export interface FleetAccount {
  id: string;
  localId?: string;
  stationId: string;
  ownerId: string;
  name: string;
  contactName: string;
  phone: string;
  email?: string;
  plateNumbers: string[];
  monthlyAmount: number;
  billingDay: number;
  status: 'active' | 'suspended';
  createdAt: string;
  updatedAt?: string;
}

export type FleetInvoiceStatus = 'draft' | 'issued' | 'paid' | 'overdue';

export interface FleetInvoice {
  id: string;
  invoiceNumber: string;
  localId?: string;
  fleetAccountId: string;
  stationId: string;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  amount: number;
  status: FleetInvoiceStatus;
  ticketIds: string[];
  issuedAt?: string;
  paidAt?: string;
  paymentMethod?: PaymentMethod;
  receiptNumber?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ManagerPermissions {
  canDeleteTickets: boolean;
  canViewProfit: boolean;
  canManagePricing: boolean;
  canCloseCash: boolean;
  canManageTeam: boolean;
  canAccessCash?: boolean;
  canCollectPayments?: boolean;
  canApplyDiscounts?: boolean;
}

export interface StationFormulaPricing {
  formulaId: WashFormulaId;
  category?: string;
  name: string;
  description: string;
  basePrice: number;
  estimatedMinutes: number;
  vehiclePrices: Partial<Record<VehicleType, number>>;
  enabled: boolean;
  /** Optional extended metadata for unified formula/package rendering. */
  tier?: ServiceTier;
  pricingMode?: ServicePricingMode;
  compatibleVehicles?: VehicleType[];
  includedServiceIds?: string[];
  requiredEquipmentIds?: string[];
}

export interface ServiceDefinition {
  id: string;
  /** Optional reference to the global catalog entry from which this local copy was imported. */
  sourceGlobalId?: string;
  sourceVersion?: number;
  name: string;
  category: string;
  /** Optional link to a station-configured ServiceTypeDefinition (e.g. lavage_complet, detailing). */
  serviceTypeId?: string;
  description: string;
  compatibleVehicles: VehicleType[];
  /** Fine-grained compatibility matrix (conditional / on_quote / no). Defaults to 'yes' if in compatibleVehicles. */
  compatibility?: Partial<Record<VehicleType, CompatibilityStatus>>;
  recommendedTier: ServiceTier;
  estimatedMinutes: number;
  pricingMode: ServicePricingMode;
  /** Used when pricingMode is 'fixed' or 'by_quantity' (unit price). */
  basePrice: number;
  /** Used when pricingMode is 'by_vehicle' (independent integer FCFA price per vehicle). */
  vehiclePrices: Partial<Record<VehicleType, number>>;
  /** Unit label when pricingMode === 'by_quantity' (e.g. 'siège', 'jante', 'véhicule'). */
  unitLabel?: string;
  /** Optional indicative reference price (non-binding). */
  indicativePrice?: number;
  /** Equipment IDs strictly required to perform this service. */
  requiredEquipmentIds: string[];
  /** Equipment IDs helpful but non-blocking if unavailable. */
  optionalEquipmentIds?: string[];
  instructions?: string;
  /** Active services appear when creating tickets; inactive or archived are hidden. */
  enabled: boolean;
  archived?: boolean;
  /** True when the service is offered standalone as an add-on option. */
  isAddon?: boolean;
  updatedAt?: string;
}

export interface ServicePackage {
  id: string;
  sourceGlobalId?: string;
  sourceVersion?: number;
  name: string;
  tier: ServiceTier;
  /** Optional link to a station-configured ServiceTypeDefinition. */
  serviceTypeId?: string;
  description: string;
  serviceIds: string[];
  compatibleVehicles: VehicleType[];
  pricingMode: ServicePricingMode;
  basePrice: number;
  vehiclePrices: Partial<Record<VehicleType, number>>;
  estimatedMinutes: number;
  enabled: boolean;
  archived?: boolean;
  updatedAt?: string;
}

export interface ServiceSupplement {
  id: string;
  name: string;
  description?: string;
  pricingMode: 'fixed' | 'by_vehicle';
  amount: number;
  vehicleAmounts?: Partial<Record<VehicleType, number>>;
  enabled: boolean;
  requiresClientApproval: boolean;
}

export interface StationEquipment {
  id: string;
  sourceGlobalId?: string;
  name: string;
  description: string;
  quantity: number;
  status: EquipmentStatus;
  notes?: string;
  updatedAt?: string;
}

export interface GlobalCatalogSnapshot {
  version: number;
  publishedAt: string;
  changelog: string;
  categories: string[];
  services: ServiceDefinition[];
  packages: ServicePackage[];
  equipments: StationEquipment[];
  supplements: ServiceSupplement[];
}

export interface StationPricing {
  /** Schema version: undefined / 1 = legacy formulas only, 2 = unified services, packages, equipment & supplements. */
  schemaVersion?: number;
  formulas: StationFormulaPricing[];
  /** User-managed service categories; kept synchronized with serviceCategories for backward compatibility. */
  categories?: string[];
  /** Owner-customizable vehicle categories for this station. */
  vehicleCategories?: VehicleCategoryDefinition[];
  /** Owner-customizable service types (e.g. Lavage express, Detailing, Mécanique légère). */
  serviceTypes?: ServiceTypeDefinition[];
  /** Owner-customizable enriched service categories (description, color, ordering, linked service type). */
  serviceCategories?: ServiceCategoryDefinition[];
  services?: ServiceDefinition[];
  packages?: ServicePackage[];
  supplements?: ServiceSupplement[];
  equipments?: StationEquipment[];
  globalCatalogVersion?: number;
  lastSyncedAt?: string;
  updatedAt?: string;
}

export interface CashSession {
  id: string;
  localId?: string;
  stationId: string;
  openedAt: string;
  closedAt?: string;
  closureDate?: string;
  openingFloat: number;
  actualByMethod: Partial<Record<PaymentMethod, number>>;
  theoreticalByMethod?: Partial<Record<PaymentMethod, number>>;
  expectedByMethod?: Partial<Record<PaymentMethod, number>>;
  theoreticalTotal?: number;
  expectedTotal?: number;
  countedTotal?: number;
  difference?: number;
  locked?: boolean;
  lockedBy?: string;
  lockedAt?: string;
  status: CashSessionStatus;
  closedBy?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface Expense {
  id: string;
  localId?: string;
  stationId: string;
  category: ExpenseCategory;
  label: string;
  amount: number;
  paymentMethod: PaymentMethod;
  expenseDate: string;
  washerId?: string;
  receiptUrl?: string;
  authorId?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PayrollEntry {
  id: string;
  localId?: string;
  stationId: string;
  washerId: string;
  periodStart: string;
  periodEnd: string;
  grossCommission: number;
  advanceAmount: number;
  netPay: number;
  status: PayrollStatus;
  paidAt?: string;
  paymentMethod?: PaymentMethod;
  receiptNumber?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ManagerInvite {
  id: string;
  localId?: string;
  stationId: string;
  ownerId: string;
  email: string;
  role: 'manager' | 'cashier';
  permissions: ManagerPermissions;
  status: ManagerInviteStatus;
  inviteToken: string;
  expiresAt?: string;
  acceptedAt?: string;
  acceptedBy?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PlanDefinition {
  id: PlanId;
  name: string;
  tagline: string;
  priceMonthly: number; // FCFA
  trialDays?: number;
  maxStations: number;
  maxWashers: number; // -1 = illimité
  maxManagers: number;
  maxBays: number; // -1 = illimité
  features: string[];
  hasCommissions: boolean;
  hasInventory: boolean;
  hasFleetLoyalty: boolean;
  hasAdvancedReports: boolean;
  hasPrioritySupport: boolean;
}

export interface UserAccount {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  plan: PlanId;
  status: AccountStatus;
  trialStartsAt?: string;
  trialEndsAt?: string;
  createdAt: string;
  city: string;
  ownerId?: string; // For managers attached to an owner
  onboardingCompleted?: boolean;
  permissions?: ManagerPermissions;
}

export type BrandAccentColor =
  | 'sky'
  | 'emerald'
  | 'amber'
  | 'violet'
  | 'rose'
  | 'indigo'
  | `#${string}`;
export type ReceiptTemplate = 'modern' | 'thermal' | 'elegant';
export type ReceiptLogoSize = 'sm' | 'md' | 'lg';
export type ReceiptLogoShape = 'rounded' | 'square' | 'circle';
export type ReceiptPaperFormat = '58mm' | '80mm' | 'a5' | 'a4';

export interface StationBranding {
  appName?: string;
  tagline?: string;
  logoDataUrl?: string;
  accentColor?: BrandAccentColor;
  address?: string;
  whatsappNumber?: string;
  receiptTemplate?: ReceiptTemplate;
  receiptHeaderNote?: string;
  receiptFooterNote?: string;
  taxLabel?: string;
  readyMessageTemplate?: string;
  showQrOnReceipt?: boolean;
  showLogoOnReceipt?: boolean;
  showWashersOnReceipt?: boolean;
  showClientPhoneOnReceipt?: boolean;
  receiptLogoSize?: ReceiptLogoSize;
  receiptLogoShape?: ReceiptLogoShape;
  wifiName?: string;
  wifiPassword?: string;
  googleMapsUrl?: string;
  instagramHandle?: string;
  loyaltyThreshold?: number;
  estimatedWaitMinutes?: number;
  welcomeBanner?: string;
}

export interface Station {
  id: string;
  ownerId: string;
  name: string;
  commune: string;
  city: string;
  phone: string;
  openingHours: string;
  managerName: string;
  managerPhone: string;
  commissionRate: number; // % paid to washers on Pro plan
  pricing?: StationPricing;
  branding?: StationBranding;
  createdAt: string;
  updatedAt?: string;
}

export interface Bay {
  id: string;
  stationId: string;
  number: number;
  name: string;
  type: 'standard' | 'haute_pression' | 'finition' | 'moteur';
  status: BayStatus;
  currentTicketId?: string;
  assignedWasherIds: string[];
  startedAt?: string;
  estimatedMinutes: number;
  updatedAt?: string;
}

export interface Washer {
  id: string;
  stationId: string;
  fullName: string;
  phone: string;
  specialty: string;
  status: 'disponible' | 'occupe' | 'repos';
  commissionPercent: number;
  payrollRule?: 'commission' | 'fixed';
  fixedMonthlySalary?: number;
  washesToday: number;
  earnedToday: number;
  hiredAt: string;
  updatedAt?: string;
}

export type TicketLineKind = 'package' | 'included_service' | 'addon' | 'supplement' | 'legacy_formula';

export interface TicketServiceItem {
  id: string;
  kind: TicketLineKind;
  serviceId: string;
  name: string;
  category: string;
  description?: string;
  packageId?: string;
  tier?: ServiceTier;
  pricingMode: ServicePricingMode;
  unitPrice: number;
  quantity: number;
  discountAmount?: number;
  totalPrice: number;
  estimatedMinutes: number;
  vehicleType: VehicleType;
  /** True when included in a package (totalPrice is always 0 to prevent double billing). */
  includedInPackage?: boolean;
  /** True when complimentary / free. */
  complimentary?: boolean;
  /** True when the line used 'on_quote' pricing and was explicitly approved. */
  quoteApproved?: boolean;
  billedAt: string;
}

export interface TicketSupplementItem {
  id: string;
  supplementId: string;
  name: string;
  amount: number;
  clientApproved: boolean;
}

export interface WashTicket {
  id: string;
  ticketNumber: string;
  stationId: string;
  plateNumber: string;
  clientName: string;
  clientPhone: string;
  vehicleType: VehicleType;
  vehicleMeta?: VehicleMetadata;
  formulaId: WashFormulaId;
  formulaName: string;
  packageId?: string;
  packageTier?: ServiceTier;
  packageName?: string;
  price: number; // FCFA (gross subtotal before ticket-level discountAmount)
  paymentMethod: PaymentMethod;
  paid: boolean;
  status: TicketStatus;
  bayId?: string;
  washerIds: string[];
  notes?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  estimatedMinutes: number;
  originalPrice?: number;
  discountAmount?: number;
  amountPaid?: number;
  serviceItems?: TicketServiceItem[];
  supplements?: TicketSupplementItem[];
  pricingCatalogVersion?: number;
  readyAt?: string;
  cancelledAt?: string;
  cancelReason?: string;
  updatedAt?: string;
}

export interface InventoryItem {
  id: string;
  stationId: string;
  name: string;
  category: 'shampoing' | 'cire' | 'interieur' | 'materiel';
  quantity: number;
  unit: string;
  minThreshold: number;
  unitCost: number;
  supplierName?: string;
  supplierPhone?: string;
  supplierEmail?: string;
  supplierAddress?: string;
  /** Preferred quantity to order when the item is at or below its threshold. */
  reorderQuantity?: number;
  lastOrderedAt?: string;
  updatedAt: string;
}

export interface FleetClient {
  id: string;
  stationId: string;
  plateNumber: string;
  name: string;
  phone: string;
  company?: string;
  washesCount: number;
  freeWashesRedeemed?: number;
  totalSpent: number;
  freeWashThreshold: number;
  lastVisit: string;
  updatedAt?: string;
}

export type AttendanceStatus = 'present' | 'absent' | 'late';

export interface WasherAttendance {
  id: string;
  washerId: string;
  stationId: string;
  date: string;
  checkInAt?: string;
  checkOutAt?: string;
  status: AttendanceStatus;
  hoursWorked?: number;
  note?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface WasherPerformance {
  id: string;
  washerId: string;
  stationId: string;
  periodStart: string;
  periodEnd: string;
  washesCount: number;
  revenueGenerated: number;
  avgRating?: number;
  onTimeRate?: number;
  efficiencyScore?: number;
  createdAt: string;
  updatedAt?: string;
}

export interface DailyTask {
  id: string;
  stationId: string;
  title: string;
  description: string;
  kind: TaskKind;
  completed: boolean;
  completedAt?: string;
  icon: 'droplets' | 'clock' | 'users' | 'shield' | 'wallet' | 'wrench' | 'sparkles' | 'package';
  createdAt?: string;
  updatedAt?: string;
}

export interface SubscriptionRequest {
  id: string;
  localId?: string;
  userId: string;
  ownerName: string;
  stationName: string;
  city: string;
  phone: string;
  currentPlan: PlanId;
  requestedPlan: PlanId;
  amount: number;
  paymentMethod: PaymentMethod;
  paymentReference: string;
  checkoutSessionId?: string;
  waveLaunchUrl?: string;
  provider?: 'manual' | 'cash' | 'wave' | 'orange_money' | 'mtn_momo' | 'moov_money';
  status: SubscriptionRequestStatus;
  adminNote?: string;
  createdAt: string;
  reviewedAt?: string;
  updatedAt?: string;
}

/** Persistent workflow messages are readable only by their owner and superadmins. */
export interface SubscriptionMessage {
  id: string;
  requestId: string;
  ownerId: string;
  kind: string;
  title: string;
  body: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

/** Provider delivery only. Counter handoffs and browser reveals are not supported. */
export type CashReferenceTransmissionChannel = 'sms' | 'whatsapp' | 'email';
export type CashReferenceDeliveryStatus = 'generated' | 'pending' | 'communicated' | 'not_transmitted';

/** Metadata only. Clear codes, HMACs and ciphertext never belong to this model. */
export interface CashSubscriptionReference {
  id: string;
  requestId: string;
  ownerId: string;
  requestedPlan: Extract<PlanId, 'starter' | 'pro'>;
  amount: number;
  issuedBy?: string;
  issuedAt: string;
  expiresAt: string;
  usedAt?: string;
  revokedAt?: string;
  expiredAt?: string;
  deliveryStatus?: CashReferenceDeliveryStatus;
  transmittedAt?: string;
  transmissionChannel?: CashReferenceTransmissionChannel;
  transmittedBy?: string;
}

export interface SupportMessage {
  id: string;
  senderRole: 'super_admin' | 'owner';
  senderName: string;
  body: string;
  createdAt: string;
  updatedAt?: string;
  ticketId?: string;
  senderId?: string;
  localId?: string;
}

export interface SupportTicket {
  id: string;
  localId?: string;
  userId: string;
  /** Links a private Owner ↔ Super admin cash chat to its subscription request. */
  subscriptionRequestId?: string;
  ownerName: string;
  stationName: string;
  subject: string;
  priority: SupportPriority;
  status: SupportStatus;
  messages: SupportMessage[];
  createdAt: string;
  updatedAt: string;
}

export type PowerUpIcon = 'wash' | 'cash' | 'settings';

export interface PowerUpEvent {
  id: string;
  label: string;
  sublabel: string;
  tone: 'success' | 'info' | 'warning' | 'upgrade';
  icon?: PowerUpIcon;
}

export interface PaymentIntent {
  id: string;
  userId: string;
  stationId?: string;
  reference: string;
  checkoutSessionId?: string;
  transactionId?: string;
  provider?: 'wave' | 'orange_money' | 'mtn_momo' | 'moov_money';
  paymentMethod?: PaymentMethod;
  webhookPayload?: Record<string, unknown>;
  verifiedAt?: string;
  ticketId?: string;
  subscriptionRequestId?: string;
  amount: number;
  currency: 'XOF';
  status: 'pending' | 'succeeded' | 'failed' | 'expired';
  plan: 'starter' | 'pro';
  currentPlan: PlanId;
  startedAt: string;
  updatedAt?: string;
}

export interface ERPDatabase {
  users: UserAccount[];
  stations: Station[];
  bays: Bay[];
  washers: Washer[];
  tickets: WashTicket[];
  inventory: InventoryItem[];
  clients: FleetClient[];
  tasks: DailyTask[];
  subscriptionRequests: SubscriptionRequest[];
  cashSessions: CashSession[];
  expenses: Expense[];
  payrollEntries: PayrollEntry[];
  attendances: WasherAttendance[];
  washerPerformances: WasherPerformance[];
  managerInvites: ManagerInvite[];
  paymentIntents: PaymentIntent[];
  supportTickets: SupportTicket[];
  fleetAccounts: FleetAccount[];
  fleetInvoices: FleetInvoice[];
  auditEntries: AuditEntry[];
}
