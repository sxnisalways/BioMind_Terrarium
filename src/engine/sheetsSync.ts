import {
  MAX_SEED_PACK_BYTES,
  getUtf8ByteLength,
  parseSeedPackJson,
  type BioMindSeedPackV1,
} from '../data/seedSchema';
import { getRecipeByKind } from '../data/starterSeeds';
import type { CustomKnowledgeSeed, TerrariumState } from './types';
import type { StorageLike } from './weather';

export const SYNC_CONFIG_STORAGE_KEY = 'biomind_sync_config_v1';

export interface SheetsSyncConfig {
  webAppUrl: string;
  lastPullAt: string | null;
  lastPullCount: number;
  lastPushAt: string | null;
  lastStatus: string | null;
}

export interface EcosystemLogPayload {
  schemaVersion: '1.0';
  event: 'terrarium_log';
  timestamp: string;
  generation: number;
  activeBots: number;
  structuresCount: number;
  discoveredRecipes: string[];
  discoveredSeedsCount: number;
  customSeedsCount: number;
  bestFitness: number;
  waterLevel: number;
}

export interface PullSeedsResult {
  ok: boolean;
  pack?: BioMindSeedPackV1;
  seeds: CustomKnowledgeSeed[];
  error?: string;
}

export interface PushLogResult {
  ok: boolean;
  payload: EcosystemLogPayload;
  error?: string;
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

export function createEmptySyncConfig(): SheetsSyncConfig {
  return {
    webAppUrl: '',
    lastPullAt: null,
    lastPullCount: 0,
    lastPushAt: null,
    lastStatus: null,
  };
}

export function validateWebAppUrl(rawUrl: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'Please enter a Google Apps Script Web App URL.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Invalid URL format. Expected an https:// Apps Script Web App URL.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only https:// URLs are allowed for secure sync.' };
  }
  return { ok: true, url: parsed.toString() };
}

export function loadSyncConfig(
  storage: StorageLike | null = getDefaultStorage(),
): SheetsSyncConfig {
  if (!storage) return createEmptySyncConfig();
  try {
    const raw = storage.getItem(SYNC_CONFIG_STORAGE_KEY);
    if (!raw) return createEmptySyncConfig();
    const parsed = JSON.parse(raw) as Partial<SheetsSyncConfig>;
    return {
      webAppUrl: typeof parsed.webAppUrl === 'string' ? parsed.webAppUrl : '',
      lastPullAt: typeof parsed.lastPullAt === 'string' ? parsed.lastPullAt : null,
      lastPullCount:
        typeof parsed.lastPullCount === 'number' && Number.isFinite(parsed.lastPullCount)
          ? parsed.lastPullCount
          : 0,
      lastPushAt: typeof parsed.lastPushAt === 'string' ? parsed.lastPushAt : null,
      lastStatus: typeof parsed.lastStatus === 'string' ? parsed.lastStatus : null,
    };
  } catch {
    return createEmptySyncConfig();
  }
}

export function saveSyncConfig(
  config: SheetsSyncConfig,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SYNC_CONFIG_STORAGE_KEY, JSON.stringify(config));
    return true;
  } catch {
    return false;
  }
}

export function clearSyncConfig(
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem?.(SYNC_CONFIG_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors.
  }
}

export function buildPullSeedsUrl(webAppUrl: string): string {
  const url = new URL(webAppUrl);
  url.searchParams.set('action', 'pullSeeds');
  return url.toString();
}

export function buildEcosystemLogPayload(
  state: TerrariumState,
  nowIso = new Date().toISOString(),
): EcosystemLogPayload {
  const recipeSet = new Set<string>();
  for (const s of state.structures) {
    try {
      recipeSet.add(getRecipeByKind(s.kind).name);
    } catch {
      recipeSet.add(s.kind);
    }
  }
  return {
    schemaVersion: '1.0',
    event: 'terrarium_log',
    timestamp: nowIso,
    generation: state.maxGeneration,
    activeBots: state.bots.length,
    structuresCount: state.structures.length,
    discoveredRecipes: Array.from(recipeSet),
    discoveredSeedsCount: state.discoveredSeeds.length,
    customSeedsCount: state.customSeeds?.length ?? 0,
    bestFitness: Number(state.bestHistoricalFitness.toFixed(2)),
    waterLevel: Number(state.waterLevel.toFixed(3)),
  };
}

/**
 * Pulls sanitized Knowledge Seeds via CORS-safe GET (no custom headers).
 */
export async function pullSeedsFromSheet(
  webAppUrl: string,
  options?: { fetchImpl?: typeof fetch; timeoutMs?: number },
): Promise<PullSeedsResult> {
  const validUrl = validateWebAppUrl(webAppUrl);
  if (!validUrl.ok) {
    return { ok: false, seeds: [], error: validUrl.error };
  }
  const fetchFn = options?.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!fetchFn) {
    return { ok: false, seeds: [], error: 'Network fetch is unavailable in this environment.' };
  }

  const endpoint = buildPullSeedsUrl(validUrl.url);
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutMs = options?.timeoutMs ?? 12_000;
  const timer = controller
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null;

  try {
    const res = await fetchFn(endpoint, {
      method: 'GET',
      signal: controller?.signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        seeds: [],
        error: `Sheets sync GET failed with HTTP ${res.status}.`,
      };
    }
    const text = await res.text();
    const bytes = getUtf8ByteLength(text);
    if (bytes > MAX_SEED_PACK_BYTES) {
      return {
        ok: false,
        seeds: [],
        error: `Remote seed pack exceeded 500 KB (${Math.round(bytes / 1024)} KB).`,
      };
    }
    const validated = parseSeedPackJson(text, bytes);
    if (!validated.ok) {
      return { ok: false, seeds: [], error: validated.error };
    }
    return {
      ok: true,
      pack: validated.pack,
      seeds: validated.normalizedSeeds,
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Sheets sync timed out while pulling seeds.'
          : `Unable to reach Sheets endpoint: ${err.message}`
        : 'Unable to reach Sheets endpoint.';
    return { ok: false, seeds: [], error: message };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Pushes sanitized ecosystem summary via CORS-safe POST (Content-Type: text/plain;charset=utf-8).
 * Avoids CORS preflight OPTIONS requests on Google Apps Script / iOS Safari.
 */
export async function pushLogToSheet(
  webAppUrl: string,
  state: TerrariumState,
  options?: { fetchImpl?: typeof fetch; timeoutMs?: number; nowIso?: string },
): Promise<PushLogResult> {
  const payload = buildEcosystemLogPayload(state, options?.nowIso);
  const validUrl = validateWebAppUrl(webAppUrl);
  if (!validUrl.ok) {
    return { ok: false, payload, error: validUrl.error };
  }
  const fetchFn = options?.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!fetchFn) {
    return { ok: false, payload, error: 'Network fetch is unavailable in this environment.' };
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutMs = options?.timeoutMs ?? 12_000;
  const timer = controller
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null;

  try {
    const res = await fetchFn(validUrl.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
      signal: controller?.signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        payload,
        error: `Sheets sync POST failed with HTTP ${res.status}.`,
      };
    }
    return { ok: true, payload };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Sheets sync timed out while pushing log.'
          : `Unable to push log to Sheets: ${err.message}`
        : 'Unable to push log to Sheets.';
    return { ok: false, payload, error: message };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Safari/iPad-safe JSON file download trigger.
 */
export function downloadJsonFile(filename: string, jsonContent: string): void {
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
