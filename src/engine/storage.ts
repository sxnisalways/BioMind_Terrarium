import { isValidCustomSeedRecord } from '../data/seedSchema';
import { MAX_EVENT_LOG, ensureBaselineSnapshot } from './eventLog';
import { isValidWeights } from './neural';
import { migrateStateToExpandedWorld } from './simulation';
import type {
  PersistedTerrariumPayload,
  TerrariumState,
  WeatherOverrideMode,
} from './types';
import type { StorageLike } from './weather';

export const STORAGE_KEY = 'biomind_terrarium_state_v1';
export const SCHEMA_VERSION = 1 as const;
const IDB_NAME = 'biomind_terrarium_db';
const IDB_STORE = 'snapshots';

const VALID_OVERRIDE_MODES: WeatherOverrideMode[] = [
  'auto',
  'clear_sun',
  'heavy_rain',
  'high_pm25',
  'deep_night',
];

export interface LoadResult {
  payload: PersistedTerrariumPayload | null;
  corrupted: boolean;
  warning: string | null;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function validatePersistedPayload(raw: unknown): raw is PersistedTerrariumPayload {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== SCHEMA_VERSION) return false;
  if (!isFiniteNumber(obj.savedAt)) return false;
  if (!VALID_OVERRIDE_MODES.includes(obj.weatherOverride as WeatherOverrideMode)) {
    return false;
  }
  if (!obj.state || typeof obj.state !== 'object') return false;
  const s = obj.state as Record<string, unknown>;
  if (
    !isFiniteNumber(s.simTimeSec) ||
    !isFiniteNumber(s.tickCount) ||
    !isFiniteNumber(s.waterLevel) ||
    !Array.isArray(s.bots) ||
    !Array.isArray(s.spores) ||
    !Array.isArray(s.nutrients) ||
    !Array.isArray(s.structures) ||
    !Array.isArray(s.lineageArchive) ||
    !Array.isArray(s.discoveredSeeds)
  ) {
    return false;
  }

  for (const bot of s.bots) {
    if (!bot || typeof bot !== 'object') return false;
    const b = bot as Record<string, unknown>;
    if (typeof b.id !== 'string' || !isFiniteNumber(b.x) || !isFiniteNumber(b.y)) {
      return false;
    }
    if (!b.genome || typeof b.genome !== 'object') return false;
    const g = b.genome as Record<string, unknown>;
    if (!isValidWeights(g.weights)) return false;
  }

  for (const st of s.structures) {
    if (!st || typeof st !== 'object') return false;
    const r = st as Record<string, unknown>;
    if (typeof r.id !== 'string' || typeof r.kind !== 'string' || !isFiniteNumber(r.integrity)) {
      return false;
    }
  }

  // Backward-compatible: customSeeds is optional (absent in TASK-001 saves).
  if (s.customSeeds !== undefined) {
    if (!Array.isArray(s.customSeeds)) return false;
  }

  // Backward-compatible: eventLog and baselineSnapshot are optional (absent in TASK-001..004 saves).
  if (s.eventLog !== undefined && !Array.isArray(s.eventLog)) {
    return false;
  }
  if (s.baselineSnapshot !== undefined && (s.baselineSnapshot === null || typeof s.baselineSnapshot !== 'object')) {
    return false;
  }

  return true;
}

export function serializeTerrarium(
  state: TerrariumState,
  weatherOverride: WeatherOverrideMode,
  savedAt = Date.now(),
): string {
  const payload: PersistedTerrariumPayload = {
    schemaVersion: SCHEMA_VERSION,
    savedAt,
    weatherOverride,
    state,
  };
  return JSON.stringify(payload);
}

function mirrorToIndexedDB(key: string, json: string): void {
  if (typeof indexedDB === 'undefined') return;
  try {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      try {
        const db = req.result;
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(json, key);
        tx.oncomplete = () => db.close();
      } catch {
        // Ignore IndexedDB quota/privacy exceptions.
      }
    };
  } catch {
    // IndexedDB unavailable in private browsing or Node test environments.
  }
}

export function saveTerrarium(
  state: TerrariumState,
  weatherOverride: WeatherOverrideMode,
  storage: StorageLike | null = getDefaultStorage(),
  nowMs = Date.now(),
): boolean {
  if (!storage) return false;
  try {
    const json = serializeTerrarium(state, weatherOverride, nowMs);
    storage.setItem(STORAGE_KEY, json);
    mirrorToIndexedDB(STORAGE_KEY, json);
    return true;
  } catch {
    return false;
  }
}

export function loadTerrarium(
  storage: StorageLike | null = getDefaultStorage(),
): LoadResult {
  if (!storage) {
    return { payload: null, corrupted: false, warning: null };
  }
  let raw: string | null = null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return { payload: null, corrupted: false, warning: null };
  }
  if (!raw) {
    return { payload: null, corrupted: false, warning: null };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!validatePersistedPayload(parsed)) {
      storage.removeItem?.(STORAGE_KEY);
      return {
        payload: null,
        corrupted: true,
        warning: 'Saved terrarium snapshot was invalid; restored a fresh ecosystem.',
      };
    }
    const rawCustom = parsed.state.customSeeds;
    parsed.state.customSeeds = Array.isArray(rawCustom)
      ? rawCustom.filter((c) => isValidCustomSeedRecord(c))
      : [];
    const rawLog = parsed.state.eventLog;
    parsed.state.eventLog = Array.isArray(rawLog)
      ? rawLog.slice(-MAX_EVENT_LOG)
      : [];
    ensureBaselineSnapshot(parsed.state, new Date(parsed.savedAt).toISOString());
    migrateStateToExpandedWorld(parsed.state);
    return { payload: parsed, corrupted: false, warning: null };
  } catch {
    storage.removeItem?.(STORAGE_KEY);
    return {
      payload: null,
      corrupted: true,
      warning: 'Saved terrarium data was corrupted; restored a fresh ecosystem.',
    };
  }
}

export function clearTerrarium(
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem?.(STORAGE_KEY);
  } catch {
    // Ignore storage removal errors.
  }
  if (typeof indexedDB !== 'undefined') {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onsuccess = () => {
        try {
          const db = req.result;
          if (db.objectStoreNames.contains(IDB_STORE)) {
            const tx = db.transaction(IDB_STORE, 'readwrite');
            tx.objectStore(IDB_STORE).delete(STORAGE_KEY);
            tx.oncomplete = () => db.close();
          } else {
            db.close();
          }
        } catch {
          // Ignore cleanup errors.
        }
      };
    } catch {
      // Ignore cleanup errors.
    }
  }
}
