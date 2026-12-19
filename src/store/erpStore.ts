import type { ERPDatabase } from '../types';
import { INITIAL_DB } from './seedData';

const STORAGE_KEY = 'lavepro_ci_erp_v3';
const SESSION_KEY = 'lavepro_ci_session_v1';

export function loadDatabase(): ERPDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_DB));
      return INITIAL_DB;
    }
    const parsed = JSON.parse(raw) as ERPDatabase;
    if (!parsed || !Array.isArray(parsed.users) || !Array.isArray(parsed.stations)) {
      return INITIAL_DB;
    }
    return parsed;
  } catch {
    return INITIAL_DB;
  }
}

export function saveDatabase(db: ERPDatabase): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function resetDatabase(): ERPDatabase {
  saveDatabase(INITIAL_DB);
  return INITIAL_DB;
}

export function loadSessionUserId(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function saveSessionUserId(userId: string | null): void {
  try {
    if (userId) {
      localStorage.setItem(SESSION_KEY, userId);
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Ignore
  }
}
