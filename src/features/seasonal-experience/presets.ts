import type {
  SeasonalCampaignSettings,
  SeasonalEventType,
  SeasonalIntensity,
  SeasonalPreset,
  SeasonalSurface,
} from './types';

export interface SeasonalPresetDefinition {
  id: SeasonalPreset;
  eventType: SeasonalEventType;
  name: string;
  defaultIntensity: SeasonalIntensity;
  surfaces: SeasonalSurface[];
  settings: SeasonalCampaignSettings;
}

export const SEASONAL_PRESETS: Record<SeasonalPreset, SeasonalPresetDefinition> = {
  'christmas-premium': {
    id: 'christmas-premium',
    eventType: 'christmas',
    name: 'Noël · Premium',
    defaultIntensity: 'balanced',
    surfaces: ['client', 'professional'],
    settings: {
      welcomeMessage: 'Joyeux Noël ! Que cette période soit remplie de joie et de réussite.',
      welcomeDurationSeconds: 9,
      snowEnabled: true,
      lightsEnabled: true,
      fireworksEnabled: false,
      confettiEnabled: false,
      particleCount: 28,
      fallSpeed: 1,
      newYearSequence: { enabled: false, startAt: '2027-01-01T00:00:00.000Z', durationSeconds: 12, oncePerSession: true },
    },
  },
  'new-year-2027-premium': {
    id: 'new-year-2027-premium',
    eventType: 'new_year',
    name: 'Nouvel An 2027 · Premium',
    defaultIntensity: 'balanced',
    surfaces: ['client', 'professional'],
    settings: {
      welcomeMessage: 'Bienvenue en 2027 ! Nous vous souhaitons une année pleine de succès, de croissance et de nouvelles opportunités.',
      welcomeDurationSeconds: 10,
      snowEnabled: false,
      lightsEnabled: true,
      fireworksEnabled: true,
      confettiEnabled: true,
      particleCount: 24,
      fallSpeed: 0.8,
      newYearSequence: { enabled: true, startAt: '2027-01-01T00:00:00.000Z', durationSeconds: 18, oncePerSession: true },
    },
  },
  'generic-premium': {
    id: 'generic-premium',
    eventType: 'custom',
    name: 'Campagne personnalisée',
    defaultIntensity: 'subtle',
    surfaces: ['client', 'professional'],
    settings: {
      welcomeMessage: 'Une expérience spéciale vous attend.',
      welcomeDurationSeconds: 8,
      snowEnabled: false,
      lightsEnabled: true,
      fireworksEnabled: false,
      confettiEnabled: false,
      particleCount: 16,
      fallSpeed: 1,
      newYearSequence: { enabled: false, startAt: '2027-01-01T00:00:00.000Z', durationSeconds: 12, oncePerSession: true },
    },
  },
};

export const INTENSITY_MULTIPLIER: Record<SeasonalIntensity, number> = {
  subtle: 0.45,
  balanced: 1,
  spectacular: 1.45,
};
