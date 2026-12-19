export type UserRole = 'super_admin' | 'owner' | 'manager';

export type PlanId = 'free_trial' | 'starter' | 'pro';

export type AccountStatus = 'active' | 'pending_approval' | 'suspended' | 'expired';

export type PaymentMethod = 'cash' | 'wave' | 'orange_money' | 'mtn_momo' | 'moov_money';

export type VehicleType = 'berline' | 'suv' | 'pickup' | 'moto' | 'minibus';

export type WashFormulaId = 'exterieur' | 'complet' | 'interieur' | 'premium' | 'moteur';

export type TicketStatus = 'waiting' | 'washing' | 'drying' | 'ready' | 'completed' | 'cancelled';

export type BayStatus = 'available' | 'occupied' | 'drying' | 'maintenance';

export type TaskKind = 'urgent' | 'routine';

export type SupportStatus = 'open' | 'in_progress' | 'resolved';

export type SupportPriority = 'urgent' | 'normal';

export type SubscriptionRequestStatus = 'pending' | 'approved' | 'rejected';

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
  passwordHash: string; // Stored locally for demo sign-in only (bcrypt/Auth handled by Supabase in prod)
  role: UserRole;
  plan: PlanId;
  status: AccountStatus;
  trialStartsAt?: string;
  trialEndsAt?: string;
  createdAt: string;
  city: string;
  ownerId?: string; // For managers attached to an owner
  onboardingCompleted?: boolean;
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
  createdAt: string;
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
}

export interface Washer {
  id: string;
  stationId: string;
  fullName: string;
  phone: string;
  specialty: string;
  status: 'disponible' | 'occupe' | 'repos';
  commissionPercent: number;
  washesToday: number;
  earnedToday: number;
  hiredAt: string;
}

export interface WashTicket {
  id: string;
  ticketNumber: string;
  stationId: string;
  plateNumber: string;
  clientName: string;
  clientPhone: string;
  vehicleType: VehicleType;
  formulaId: WashFormulaId;
  formulaName: string;
  price: number; // FCFA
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
}

export interface SubscriptionRequest {
  id: string;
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
  status: SubscriptionRequestStatus;
  adminNote?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface SupportMessage {
  id: string;
  senderRole: 'super_admin' | 'owner';
  senderName: string;
  body: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  userId: string;
  ownerName: string;
  stationName: string;
  subject: string;
  priority: SupportPriority;
  status: SupportStatus;
  messages: SupportMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface PowerUpEvent {
  id: string;
  label: string;
  sublabel: string;
  tone: 'success' | 'info' | 'warning' | 'upgrade';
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
  supportTickets: SupportTicket[];
}
