import { SEASONAL_PRESETS } from './presets';
import {
  SEASONAL_EVENT_TYPES,
  SEASONAL_INTENSITIES,
  SEASONAL_STATUSES,
  SEASONAL_SURFACES,
  type SeasonalCampaign,
  type SeasonalCampaignSettings,
  type SeasonalEventType,
  type SeasonalIntensity,
  type SeasonalPreset,
  type SeasonalSurface,
} from './types';

const MAX_PARTICLES = 72;
const MAX_WELCOME_SECONDS = 30;
const MAX_SEQUENCE_SECONDS = 30;
const DEFAULT_TIMEZONE = 'Africa/Abidjan';

export interface CampaignValidationResult {
  campaign: SeasonalCampaign | null;
  errors: string[];
}

function boundedNumber(value: unknown, fallback: number, min: number, max: number): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? Math.max(min, Math.min(max, Math.round(numeric))) : fallback;
}

function cleanString(value: unknown, fallback: string, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : fallback;
}

export function normalizeCampaign(value: unknown): CampaignValidationResult {
  if (!value || typeof value !== 'object') return { campaign: null, errors: ['La configuration de campagne est invalide.'] };
  const candidate = value as Record<string, unknown>;
  const errors: string[] = [];
  const eventType = candidate.eventType;
  const status = candidate.status;
  const intensity = candidate.intensity;
  const preset = candidate.animationPreset;
  const startAt = typeof candidate.startAt === 'string' ? candidate.startAt : '';
  const endAt = candidate.endAt === null || candidate.endAt === '' ? null : typeof candidate.endAt === 'string' ? candidate.endAt : null;
  const settingsInput = candidate.settings && typeof candidate.settings === 'object' ? candidate.settings as Record<string, unknown> : {};
  const sequenceInput = settingsInput.newYearSequence && typeof settingsInput.newYearSequence === 'object'
    ? settingsInput.newYearSequence as Record<string, unknown>
    : {};

  if (!SEASONAL_EVENT_TYPES.includes(eventType as SeasonalEventType)) errors.push('Type de campagne inconnu.');
  if (!SEASONAL_STATUSES.includes(status as SeasonalCampaign['status'])) errors.push('Statut de campagne inconnu.');
  if (!SEASONAL_INTENSITIES.includes(intensity as SeasonalIntensity)) errors.push('Intensité non autorisée.');
  if (typeof preset !== 'string' || !(preset in SEASONAL_PRESETS)) errors.push('Preset visuel non autorisé.');
  const startMs = Date.parse(startAt);
  const endMs = endAt === null ? null : Date.parse(endAt);
  if (!Number.isFinite(startMs)) errors.push('Date de début invalide.');
  if (endAt !== null && !Number.isFinite(endMs)) errors.push('Date de fin invalide.');
  if (endMs !== null && Number.isFinite(startMs) && Number.isFinite(endMs) && endMs <= startMs) errors.push('La fin doit être postérieure au début.');

  const rawSurfaces = Array.isArray(candidate.targetSurfaces) ? candidate.targetSurfaces : [];
  const targetSurfaces = [...new Set(rawSurfaces.filter((item): item is SeasonalSurface => SEASONAL_SURFACES.includes(item as SeasonalSurface)))];
  if (targetSurfaces.length === 0) errors.push('Sélectionnez au moins une surface.');

  if (errors.length > 0) return { campaign: null, errors };
  const defaults = SEASONAL_PRESETS[preset as SeasonalPreset].settings;
  const campaign: SeasonalCampaign = {
    id: cleanString(candidate.id, '', 80),
    slug: cleanString(candidate.slug, `campaign-${Date.now()}`, 80).toLowerCase().replace(/[^a-z0-9-]/g, '-'),
    name: cleanString(candidate.name, 'Campagne saisonnière', 100),
    eventType: eventType as SeasonalEventType,
    description: typeof candidate.description === 'string' ? candidate.description.trim().slice(0, 500) : null,
    enabled: candidate.enabled === true,
    status: status as SeasonalCampaign['status'],
    startAt,
    endAt,
    timezone: cleanString(candidate.timezone, DEFAULT_TIMEZONE, 64),
    priority: boundedNumber(candidate.priority, 0, -1000, 1000),
    animationPreset: preset as SeasonalPreset,
    intensity: intensity as SeasonalIntensity,
    targetSurfaces,
    deviceTargets: Array.isArray(candidate.deviceTargets)
      ? [...new Set(candidate.deviceTargets.filter((device): device is string => ['desktop', 'tablet', 'mobile'].includes(String(device))))]
      : ['desktop', 'tablet', 'mobile'],
    settings: {
      welcomeMessage: cleanString(settingsInput.welcomeMessage, defaults.welcomeMessage, 240),
      welcomeDurationSeconds: boundedNumber(settingsInput.welcomeDurationSeconds, defaults.welcomeDurationSeconds, 3, MAX_WELCOME_SECONDS),
      snowEnabled: settingsInput.snowEnabled === undefined ? defaults.snowEnabled : settingsInput.snowEnabled === true,
      lightsEnabled: settingsInput.lightsEnabled === undefined ? defaults.lightsEnabled : settingsInput.lightsEnabled === true,
      fireworksEnabled: settingsInput.fireworksEnabled === undefined ? defaults.fireworksEnabled : settingsInput.fireworksEnabled === true,
      confettiEnabled: settingsInput.confettiEnabled === undefined ? defaults.confettiEnabled : settingsInput.confettiEnabled === true,
      particleCount: boundedNumber(settingsInput.particleCount, defaults.particleCount, 0, MAX_PARTICLES),
      fallSpeed: Math.max(0.4, Math.min(1.5, Number.isFinite(Number(settingsInput.fallSpeed)) ? Number(settingsInput.fallSpeed) : defaults.fallSpeed)),
      newYearSequence: {
        enabled: sequenceInput.enabled === true,
        startAt: typeof sequenceInput.startAt === 'string' && Number.isFinite(Date.parse(sequenceInput.startAt)) ? sequenceInput.startAt : defaults.newYearSequence.startAt,
        durationSeconds: boundedNumber(sequenceInput.durationSeconds, defaults.newYearSequence.durationSeconds, 3, MAX_SEQUENCE_SECONDS),
        oncePerSession: sequenceInput.oncePerSession !== false,
      },
    } satisfies SeasonalCampaignSettings,
  };
  return { campaign, errors: [] };
}

export function parseRpcCampaign(data: unknown): SeasonalCampaign | null {
  if (data === null || data === undefined) return null;
  if (Array.isArray(data)) return data.length ? parseRpcCampaign(data[0]) : null;
  const raw = data as Record<string, unknown>;
  const candidate = {
    ...raw,
    id: raw.id,
    slug: raw.slug,
    name: raw.name,
    eventType: raw.event_type ?? raw.eventType,
    description: raw.description,
    enabled: raw.enabled,
    status: raw.status,
    startAt: raw.start_at ?? raw.startAt,
    endAt: raw.end_at ?? raw.endAt,
    timezone: raw.timezone,
    priority: raw.priority,
    animationPreset: raw.animation_preset ?? raw.animationPreset,
    intensity: raw.intensity,
    targetSurfaces: raw.target_surfaces ?? raw.targetSurfaces,
    deviceTargets: raw.device_targets ?? raw.deviceTargets,
    settings: raw.settings,
  };
  return normalizeCampaign(candidate).campaign;
}
