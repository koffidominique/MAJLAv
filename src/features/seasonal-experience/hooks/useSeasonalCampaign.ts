import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../../lib/supabase';
import { getNextCampaignBoundary, isCampaignWithinWindow } from '../date-helpers';
import { parseRpcCampaign } from '../validation';
import type { SeasonalCampaign, SeasonalSurface } from '../types';

const QUERY_KEY = ['seasonal-experience', 'campaign'] as const;
const CACHE_KEY_PREFIX = 'majlav-seasonal-experience-cache-v1';
const cacheKeyFor = (surface: SeasonalSurface) => `${CACHE_KEY_PREFIX}:${surface}`;
const MAX_CACHE_AGE_MS = 4 * 60 * 60 * 1000;
const MAX_SCHEDULER_DELAY_MS = 24 * 60 * 60 * 1000;

interface PersistedCampaign {
  cachedAt: number;
  campaign: SeasonalCampaign;
}

function readRecentCampaign(surface: SeasonalSurface, now = Date.now()): SeasonalCampaign | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(cacheKeyFor(surface));
    if (!stored) return null;
    const parsed = JSON.parse(stored) as PersistedCampaign;
    if (!parsed || typeof parsed.cachedAt !== 'number' || now - parsed.cachedAt > MAX_CACHE_AGE_MS) return null;
    const validated = parseRpcCampaign(parsed.campaign);
    return validated && isCampaignWindowPossible(validated, now) ? validated : null;
  } catch {
    return null;
  }
}

function isCampaignWindowPossible(campaign: SeasonalCampaign, now: number): boolean {
  if (!campaign.enabled || !['scheduled', 'published'].includes(campaign.status)) return false;
  const start = Date.parse(campaign.startAt);
  const end = campaign.endAt === null ? Number.POSITIVE_INFINITY : Date.parse(campaign.endAt);
  return Number.isFinite(start) && (campaign.endAt === null || Number.isFinite(end)) && end > now;
}

function persistCampaign(surface: SeasonalSurface, campaign: SeasonalCampaign | null) {
  if (typeof window === 'undefined') return;
  try {
    const cacheKey = cacheKeyFor(surface);
    if (!campaign) window.localStorage.removeItem(cacheKey);
    else window.localStorage.setItem(cacheKey, JSON.stringify({ cachedAt: Date.now(), campaign } satisfies PersistedCampaign));
  } catch {
    // Cache storage is optional. A network error must never block the ERP.
  }
}

async function fetchCampaign(surface: SeasonalSurface): Promise<SeasonalCampaign | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('get_seasonal_campaign', { p_surface: surface });
  if (error) {
    const cached = readRecentCampaign(surface);
    if (cached) return cached;
    throw error;
  }
  const campaign = parseRpcCampaign(data);
  if (campaign && isCampaignWindowPossible(campaign, Date.now())) {
    persistCampaign(surface, campaign);
    return campaign;
  }
  persistCampaign(surface, null);
  return null;
}

export function useSeasonalCampaign(surface: SeasonalSurface = 'professional') {
  const query = useQuery({
    queryKey: [...QUERY_KEY, surface],
    queryFn: () => fetchCampaign(surface),
    staleTime: 30_000,
    gcTime: 30 * 60_000,
    retry: false,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });

  useEffect(() => {
    const campaign = query.data;
    const boundary = getNextCampaignBoundary(campaign ?? null);
    if (boundary === null) return;
    const delay = Math.max(0, Math.min(boundary - Date.now() + 25, MAX_SCHEDULER_DELAY_MS));
    const timeoutId = window.setTimeout(() => void query.refetch(), delay);
    return () => window.clearTimeout(timeoutId);
  }, [query.data, query.refetch]);

  const active = query.data && isCampaignWithinWindow(query.data) ? query.data : null;
  return { campaign: active, upcomingOrCached: query.data ?? null, loading: query.isLoading, error: query.error };
}
