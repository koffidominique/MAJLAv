import type { SeasonalCampaign, SeasonalIntensity } from './types';
import { INTENSITY_MULTIPLIER } from './presets';

export interface DeviceCapabilities {
  surface: 'desktop' | 'tablet' | 'mobile';
  maxParticles: number;
  lowPower: boolean;
}

export function detectDeviceCapabilities(): DeviceCapabilities {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') {
    return { surface: 'desktop', maxParticles: 28, lowPower: false };
  }
  const width = window.matchMedia?.('(max-width: 767px)').matches ? 'mobile'
    : window.matchMedia?.('(max-width: 1023px)').matches ? 'tablet' : 'desktop';
  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const lowPower = cores <= 4 || (typeof memory === 'number' && memory <= 4);
  const maxParticles = lowPower ? 14 : width === 'mobile' ? 18 : width === 'tablet' ? 28 : 54;
  return { surface: width, maxParticles, lowPower };
}

export function getParticleCount(
  campaign: Pick<SeasonalCampaign, 'settings' | 'intensity'>,
  capabilities: DeviceCapabilities,
  reducedMotion: boolean,
): number {
  if (reducedMotion) return 0;
  const multiplier = INTENSITY_MULTIPLIER[campaign.intensity as SeasonalIntensity] ?? 0.45;
  const configured = Math.max(0, Math.min(72, Number(campaign.settings.particleCount) || 0));
  return Math.min(capabilities.maxParticles, Math.round(configured * multiplier));
}
