export const SEASONAL_EVENT_TYPES = ['christmas', 'new_year', 'custom'] as const;
export type SeasonalEventType = (typeof SEASONAL_EVENT_TYPES)[number];

export const SEASONAL_STATUSES = ['draft', 'scheduled', 'published', 'suspended', 'archived'] as const;
export type SeasonalCampaignStatus = (typeof SEASONAL_STATUSES)[number];

export const SEASONAL_INTENSITIES = ['subtle', 'balanced', 'spectacular'] as const;
export type SeasonalIntensity = (typeof SEASONAL_INTENSITIES)[number];

export const SEASONAL_SURFACES = ['client', 'professional'] as const;
export type SeasonalSurface = (typeof SEASONAL_SURFACES)[number];

export type SeasonalPreset = 'christmas-premium' | 'new-year-2027-premium' | 'generic-premium';

export interface NewYearSequenceSettings {
  enabled: boolean;
  startAt: string;
  durationSeconds: number;
  oncePerSession: boolean;
}

export interface SeasonalCampaignSettings {
  welcomeMessage: string;
  welcomeDurationSeconds: number;
  snowEnabled: boolean;
  lightsEnabled: boolean;
  fireworksEnabled: boolean;
  confettiEnabled: boolean;
  particleCount: number;
  fallSpeed: number;
  newYearSequence: NewYearSequenceSettings;
}

export interface SeasonalCampaign {
  id: string;
  slug: string;
  name: string;
  eventType: SeasonalEventType;
  description: string | null;
  enabled: boolean;
  status: SeasonalCampaignStatus;
  startAt: string;
  endAt: string | null;
  timezone: string;
  priority: number;
  animationPreset: SeasonalPreset;
  intensity: SeasonalIntensity;
  targetSurfaces: SeasonalSurface[];
  deviceTargets: string[];
  settings: SeasonalCampaignSettings;
  createdAt?: string;
  updatedAt?: string;
}

export interface SeasonalExperienceSettings {
  globalEnabled: boolean;
  suspendedUntil: string | null;
  updatedAt?: string;
}

export type SeasonalCampaignStatusLabel = 'Brouillon' | 'Programmée' | 'Active' | 'Suspendue' | 'Expirée' | 'Archivée';
