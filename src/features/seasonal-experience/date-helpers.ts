import type { SeasonalCampaign, SeasonalCampaignStatusLabel } from './types';

const DATE_TIME_LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

function datePartsInZone(date: Date, timeZone: string): Record<string, number> {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, Number(value)]));
}

export function localDateTimeToIso(value: string, timeZone: string): string | null {
  const match = value.match(DATE_TIME_LOCAL_PATTERN);
  if (!match) return null;
  const [, y, mo, d, h, mi] = match;
  const desired = { year: Number(y), month: Number(mo), day: Number(d), hour: Number(h), minute: Number(mi) };
  const utcGuess = Date.UTC(desired.year, desired.month - 1, desired.day, desired.hour, desired.minute);

  try {
    const firstParts = datePartsInZone(new Date(utcGuess), timeZone);
    const firstOffset = Date.UTC(firstParts.year!, firstParts.month! - 1, firstParts.day!, firstParts.hour!, firstParts.minute!) - utcGuess;
    const timestamp = utcGuess - firstOffset;
    const resolved = datePartsInZone(new Date(timestamp), timeZone);
    if (Object.keys(desired).some((key) => resolved[key] !== desired[key as keyof typeof desired])) return null;
    return new Date(timestamp).toISOString();
  } catch {
    return null;
  }
}

export function isoToLocalDateTime(value: string | null, timeZone: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  try {
    const parts = datePartsInZone(date, timeZone);
    return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}T${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`;
  } catch {
    return '';
  }
}

export function isCampaignWithinWindow(campaign: Pick<SeasonalCampaign, 'startAt' | 'endAt' | 'enabled' | 'status'>, now = Date.now()): boolean {
  if (!campaign.enabled || !['scheduled', 'published'].includes(campaign.status)) return false;
  const startsAt = Date.parse(campaign.startAt);
  const endsAt = campaign.endAt === null ? Number.POSITIVE_INFINITY : Date.parse(campaign.endAt);
  return Number.isFinite(startsAt) && (campaign.endAt === null || Number.isFinite(endsAt)) && startsAt <= now && now < endsAt;
}

export function resolveActiveCampaign<T extends SeasonalCampaign>(
  campaigns: readonly T[],
  options: { globalEnabled: boolean; suspendedUntil?: string | null; now?: number },
): T | null {
  const now = options.now ?? Date.now();
  if (!options.globalEnabled) return null;
  const suspendedUntil = options.suspendedUntil ? Date.parse(options.suspendedUntil) : Number.NaN;
  if (Number.isFinite(suspendedUntil) && now < suspendedUntil) return null;
  return campaigns
    .filter((campaign) => isCampaignWithinWindow(campaign, now))
    .sort((a, b) => b.priority - a.priority || Date.parse(b.startAt) - Date.parse(a.startAt) || a.id.localeCompare(b.id))[0] ?? null;
}

export function getCampaignStatusLabel(campaign: SeasonalCampaign, now = Date.now()): SeasonalCampaignStatusLabel {
  if (campaign.status === 'archived') return 'Archivée';
  if (campaign.status === 'draft') return 'Brouillon';
  if (campaign.status === 'suspended' || !campaign.enabled) return 'Suspendue';
  const start = Date.parse(campaign.startAt);
  const end = campaign.endAt ? Date.parse(campaign.endAt) : Number.POSITIVE_INFINITY;
  if (Number.isFinite(end) && now >= end) return 'Expirée';
  if (Number.isFinite(start) && now < start) return 'Programmée';
  if (isCampaignWithinWindow(campaign, now)) return 'Active';
  return 'Brouillon';
}

export function getNextCampaignBoundary(campaign: SeasonalCampaign | null, now = Date.now()): number | null {
  if (!campaign || !['scheduled', 'published'].includes(campaign.status) || !campaign.enabled) return null;
  const start = Date.parse(campaign.startAt);
  const end = campaign.endAt ? Date.parse(campaign.endAt) : Number.POSITIVE_INFINITY;
  if (start > now) return start;
  if (end > now && Number.isFinite(end)) return end;
  return null;
}
