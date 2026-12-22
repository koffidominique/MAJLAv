import type { GlobalCatalogSnapshot } from '../types';
import { createDefaultGlobalCatalog } from './serviceCatalog';
import { isSupabaseConfigured, supabase } from './supabase';

const STORAGE_KEY = 'lavepro_global_service_catalog_v1';
const HISTORY_STORAGE_KEY = 'lavepro_global_service_catalog_history_v1';
const MAX_LOCAL_HISTORY = 20;

export interface GlobalCatalogVersionSummary {
  version: number;
  publishedAt: string;
  changelog: string;
  serviceCount: number;
  packageCount: number;
}

export function validateGlobalCatalogSnapshot(
  snapshot: Pick<GlobalCatalogSnapshot, 'services' | 'packages' | 'equipments' | 'supplements'>
): string | null {
  const serviceIds = new Set<string>();
  for (const service of snapshot.services) {
    if (!service.id.trim()) return 'Une prestation globale n’a pas d’identifiant.';
    if (serviceIds.has(service.id)) return `Identifiant de prestation globale en doublon : ${service.id}.`;
    serviceIds.add(service.id);
  }
  const packageIds = new Set<string>();
  for (const pkg of snapshot.packages) {
    if (!pkg.id.trim()) return 'Un forfait global n’a pas d’identifiant.';
    if (packageIds.has(pkg.id)) return `Identifiant de forfait global en doublon : ${pkg.id}.`;
    for (const serviceId of pkg.serviceIds) {
      if (!serviceIds.has(serviceId)) {
        return `Le forfait « ${pkg.name} » référence une prestation inexistante : ${serviceId}.`;
      }
    }
    packageIds.add(pkg.id);
  }
  const equipmentIds = new Set<string>();
  for (const eq of snapshot.equipments) {
    if (!eq.id.trim()) return 'Un équipement global n’a pas d’identifiant.';
    if (equipmentIds.has(eq.id)) return `Identifiant d’équipement global en doublon : ${eq.id}.`;
    equipmentIds.add(eq.id);
  }
  const supplementIds = new Set<string>();
  for (const sup of snapshot.supplements) {
    if (!sup.id.trim()) return 'Un supplément global n’a pas d’identifiant.';
    if (supplementIds.has(sup.id)) return `Identifiant de supplément global en doublon : ${sup.id}.`;
    supplementIds.add(sup.id);
  }
  return null;
}

function toSummary(snapshot: GlobalCatalogSnapshot): GlobalCatalogVersionSummary {
  return {
    version: snapshot.version,
    publishedAt: snapshot.publishedAt,
    changelog: snapshot.changelog,
    serviceCount: snapshot.services.length,
    packageCount: snapshot.packages.length,
  };
}

export function loadGlobalCatalogLocal(): GlobalCatalogSnapshot {
  if (typeof window === 'undefined') return createDefaultGlobalCatalog();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultGlobalCatalog();
    const parsed = JSON.parse(raw) as Partial<GlobalCatalogSnapshot>;
    if (
      typeof parsed.version === 'number' &&
      Array.isArray(parsed.services) &&
      Array.isArray(parsed.packages)
    ) {
      const defaults = createDefaultGlobalCatalog();
      return {
        version: parsed.version,
        publishedAt: typeof parsed.publishedAt === 'string' ? parsed.publishedAt : defaults.publishedAt,
        changelog: typeof parsed.changelog === 'string' ? parsed.changelog : defaults.changelog,
        categories: Array.isArray(parsed.categories) && parsed.categories.length > 0 ? parsed.categories : defaults.categories,
        services: parsed.services,
        packages: parsed.packages,
        equipments: Array.isArray(parsed.equipments) ? parsed.equipments : defaults.equipments,
        supplements: Array.isArray(parsed.supplements) ? parsed.supplements : defaults.supplements,
      };
    }
  } catch {
    // Ignore storage read errors and fall back to bundled reference catalog.
  }
  return createDefaultGlobalCatalog();
}

export function loadGlobalCatalogHistoryLocal(): GlobalCatalogVersionSummary[] {
  const current = loadGlobalCatalogLocal();
  if (typeof window === 'undefined') return [toSummary(current)];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as GlobalCatalogVersionSummary[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.sort((a, b) => b.version - a.version);
      }
    }
  } catch {
    // Fall back to current snapshot summary.
  }
  return [toSummary(current)];
}

function recordCatalogHistoryLocal(snapshot: GlobalCatalogSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadGlobalCatalogHistoryLocal().filter((entry) => entry.version !== snapshot.version);
    const next = [toSummary(snapshot), ...existing]
      .sort((a, b) => b.version - a.version)
      .slice(0, MAX_LOCAL_HISTORY);
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors in restricted frames.
  }
}

export function saveGlobalCatalogLocal(snapshot: GlobalCatalogSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    recordCatalogHistoryLocal(snapshot);
  } catch {
    // Ignore storage quota errors in restricted frames.
  }
}

/**
 * Attempt to read the latest published global catalog from Supabase.
 * Falls back cleanly to the local/bundled catalog when the migration isn't applied yet.
 */
export async function fetchGlobalCatalog(): Promise<GlobalCatalogSnapshot> {
  const local = loadGlobalCatalogLocal();
  if (!isSupabaseConfigured || !supabase) return local;
  try {
    const { data, error } = await supabase
      .from('global_service_catalog')
      .select('version, published_at, changelog, payload')
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) return local;
    const payload = (data.payload ?? {}) as Partial<GlobalCatalogSnapshot>;
    if (!Array.isArray(payload.services) || !Array.isArray(payload.packages)) return local;
    const merged: GlobalCatalogSnapshot = {
      version: Number(data.version) || local.version,
      publishedAt: String(data.published_at ?? local.publishedAt),
      changelog: String(data.changelog ?? ''),
      categories: Array.isArray(payload.categories) ? payload.categories : local.categories,
      services: payload.services,
      packages: payload.packages,
      equipments: Array.isArray(payload.equipments) ? payload.equipments : local.equipments,
      supplements: Array.isArray(payload.supplements) ? payload.supplements : local.supplements,
    };
    saveGlobalCatalogLocal(merged);
    return merged;
  } catch {
    return local;
  }
}

export async function fetchGlobalCatalogHistory(): Promise<GlobalCatalogVersionSummary[]> {
  const local = loadGlobalCatalogHistoryLocal();
  if (!isSupabaseConfigured || !supabase) return local;
  try {
    const { data, error } = await supabase
      .from('global_service_catalog')
      .select('version, published_at, changelog, payload')
      .order('version', { ascending: false })
      .limit(MAX_LOCAL_HISTORY);
    if (error || !data || data.length === 0) return local;
    return data.map((row) => {
      const payload = (row.payload ?? {}) as Partial<GlobalCatalogSnapshot>;
      return {
        version: Number(row.version) || 1,
        publishedAt: String(row.published_at ?? ''),
        changelog: String(row.changelog ?? ''),
        serviceCount: Array.isArray(payload.services) ? payload.services.length : 0,
        packageCount: Array.isArray(payload.packages) ? payload.packages.length : 0,
      };
    });
  } catch {
    return local;
  }
}

/**
 * Publish a new version of the global reference catalog (SuperAdmin only).
 * Always increments version and preserves station-level customizations.
 */
export async function publishGlobalCatalog(
  next: Omit<GlobalCatalogSnapshot, 'version' | 'publishedAt'>,
  currentVersion: number
): Promise<{ ok: boolean; snapshot: GlobalCatalogSnapshot; remoteSaved: boolean; error?: string }> {
  const validationError = validateGlobalCatalogSnapshot(next);
  const current = loadGlobalCatalogLocal();
  if (validationError) {
    return { ok: false, snapshot: current, remoteSaved: false, error: validationError };
  }

  const snapshot: GlobalCatalogSnapshot = {
    ...next,
    version: Math.max(1, currentVersion + 1),
    publishedAt: new Date().toISOString(),
  };

  if (!isSupabaseConfigured || !supabase) {
    saveGlobalCatalogLocal(snapshot);
    return { ok: true, snapshot, remoteSaved: false };
  }
  try {
    const { error } = await supabase.from('global_service_catalog').insert({
      version: snapshot.version,
      published_at: snapshot.publishedAt,
      changelog: snapshot.changelog,
      payload: {
        categories: snapshot.categories,
        services: snapshot.services,
        packages: snapshot.packages,
        equipments: snapshot.equipments,
        supplements: snapshot.supplements,
      },
    });
    if (error) {
      const code = (error as { code?: string }).code ?? '';
      if (code === '42501') {
        return {
          ok: false,
          snapshot: current,
          remoteSaved: false,
          error: 'Publication refusée : droits SuperAdmin insuffisants sur Supabase.',
        };
      }
      if (code === '23505') {
        return {
          ok: false,
          snapshot: current,
          remoteSaved: false,
          error: `La version v${snapshot.version} existe déjà sur Supabase. Rechargez le catalogue avant de republier.`,
        };
      }
      saveGlobalCatalogLocal(snapshot);
      return {
        ok: true,
        snapshot,
        remoteSaved: false,
        error:
          code === '42P01' || code === 'PGRST205'
            ? 'Publié localement (la table distante global_service_catalog n’est pas encore migrée).'
            : `Publié localement uniquement (${error.message || 'erreur réseau Supabase'}).`,
      };
    }
    saveGlobalCatalogLocal(snapshot);
    return { ok: true, snapshot, remoteSaved: true };
  } catch {
    saveGlobalCatalogLocal(snapshot);
    return {
      ok: true,
      snapshot,
      remoteSaved: false,
      error: 'Publié localement (serveur Supabase inaccessible).',
    };
  }
}
