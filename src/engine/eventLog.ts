import type {
  AwayDigestSummary,
  BaselineSnapshot,
  EventCategory,
  StructureKind,
  TerrariumEventEntry,
  TerrariumState,
  WeatherData,
} from './types';

export const MAX_EVENT_LOG = 50;
export const AWAY_DIGEST_MIN_MS = 5 * 60 * 1000;

export const EVENT_CATEGORY_LABELS_TH: Record<'all' | EventCategory, string> = {
  all: 'ทั้งหมด',
  evolution: 'วิวัฒนาการ',
  structure: 'สิ่งก่อสร้าง',
  weather: 'อากาศ',
  knowledge: 'ความรู้',
};

export const STRUCTURE_LABELS_TH: Record<StructureKind, string> = {
  moss_filter_tower: 'หอกรองมอส',
  rain_dome: 'โดมกักฝน',
  acoustic_shrine: 'แท่นเสียงสะท้อน',
  wind_arch: 'ซุ้มสายลม',
};

export function formatThaiHHMM(input: Date | number | string = Date.now()): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '00:00';
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatAwayDurationTh(elapsedMs: number): string {
  const totalMinutes = Math.max(1, Math.floor(elapsedMs / 60_000));
  if (totalMinutes < 60) {
    return `${totalMinutes} นาที`;
  }
  const totalHours = Math.floor(totalMinutes / 60);
  const remMins = totalMinutes % 60;
  if (totalHours < 24) {
    return remMins > 0 ? `${totalHours} ชม. ${remMins} นาที` : `${totalHours} ชม.`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `${days} วัน ${remHours} ชม.` : `${days} วัน`;
}

export function createBaselineSnapshot(
  state: TerrariumState,
  createdAtIso = new Date().toISOString(),
): BaselineSnapshot {
  return {
    createdAtIso,
    generation: state.maxGeneration,
    activeBots: state.bots.length,
    structuresCount: state.structures.length,
    discoveredSeedsCount: state.discoveredSeeds.length,
    bestFitness: Math.round(state.bestHistoricalFitness),
    waterLevel: Number(state.waterLevel.toFixed(2)),
    globalBuffLevel: state.globalBuffLevel ?? 0,
  };
}

/**
 * Ensures an immutable baseline snapshot exists on state (never overwrites an existing snapshot).
 */
export function ensureBaselineSnapshot(
  state: TerrariumState,
  fallbackCreatedAtIso?: string,
): BaselineSnapshot {
  if (!state.baselineSnapshot || typeof state.baselineSnapshot !== 'object') {
    state.baselineSnapshot = createBaselineSnapshot(state, fallbackCreatedAtIso);
  }
  return state.baselineSnapshot;
}

export interface BaselineDeltas {
  generation: number;
  activeBots: number;
  structuresCount: number;
  discoveredSeedsCount: number;
  bestFitness: number;
  waterLevelPct: number;
  globalBuffLevel: number;
}

export function computeBaselineDeltas(
  baseline: BaselineSnapshot,
  current: TerrariumState,
): BaselineDeltas {
  return {
    generation: current.maxGeneration - baseline.generation,
    activeBots: current.bots.length - baseline.activeBots,
    structuresCount: current.structures.length - baseline.structuresCount,
    discoveredSeedsCount: current.discoveredSeeds.length - baseline.discoveredSeedsCount,
    bestFitness: Math.round(current.bestHistoricalFitness) - Math.round(baseline.bestFitness),
    waterLevelPct: Math.round(current.waterLevel * 100) - Math.round(baseline.waterLevel * 100),
    globalBuffLevel: (current.globalBuffLevel ?? 0) - baseline.globalBuffLevel,
  };
}

export interface NewEventInput {
  category: EventCategory;
  textTh: string;
  isOffline?: boolean;
  isMilestone?: boolean;
  timestampMs?: number;
}

export function appendEventLog(
  state: TerrariumState,
  input: NewEventInput,
): TerrariumEventEntry {
  if (!Array.isArray(state.eventLog)) {
    state.eventLog = [];
  }
  const nowMs = input.timestampMs ?? Date.now();
  const entry: TerrariumEventEntry = {
    id: `evt-${state.nextEntityId}-${nowMs}`,
    timestampIso: new Date(nowMs).toISOString(),
    hhmm: formatThaiHHMM(nowMs),
    category: input.category,
    textTh: input.textTh,
    ...(input.isOffline ? { isOffline: true } : {}),
    ...(input.isMilestone ? { isMilestone: true } : {}),
  };
  state.nextEntityId += 1;

  state.eventLog.push(entry);
  if (state.eventLog.length > MAX_EVENT_LOG) {
    state.eventLog.splice(0, state.eventLog.length - MAX_EVENT_LOG);
  }
  return entry;
}

export function filterEventLog(
  entries: TerrariumEventEntry[] | undefined,
  category: 'all' | EventCategory = 'all',
): TerrariumEventEntry[] {
  if (!entries || entries.length === 0) return [];
  const reversed = [...entries].reverse();
  if (category === 'all') return reversed;
  return reversed.filter((e) => e.category === category);
}

export function classifyWeatherEventTag(
  weather: WeatherData,
): { tag: string; textTh: string } | null {
  if (weather.precipitationMm >= 4.0 || weather.mode === 'heavy_rain') {
    return {
      tag: 'heavy_rain',
      textTh: `ฝนตกหนักในโดม (${weather.precipitationMm.toFixed(1)} มม.)`,
    };
  }
  if (weather.pm25 >= 50 || weather.mode === 'high_pm25') {
    return {
      tag: 'high_pm25',
      textTh: `ฝุ่น PM2.5 สูงขึ้น (${Math.round(weather.pm25)} µg/m³)`,
    };
  }
  if (!weather.isDay || weather.mode === 'deep_night') {
    return {
      tag: 'deep_night',
      textTh: 'บรรยากาศเข้าสู่ยามค่ำคืนเรืองแสง',
    };
  }
  if (weather.mode === 'clear_sun' || (weather.isDay && weather.cloudCoverPct <= 25 && weather.pm25 < 35)) {
    return {
      tag: 'clear_sun',
      textTh: `ท้องฟ้าปลอดโปร่ง แดดอุ่น (${Math.round(weather.temperatureC)}°C)`,
    };
  }
  return null;
}

export function buildAwayDigest(options: {
  elapsedMs: number;
  generationDelta: number;
  structuresBuiltDelta: number;
  structuresUpgradedDelta: number;
  newSeedsCount: number;
  birthsDelta: number;
  archiveDelta: number;
  events: TerrariumEventEntry[];
}): AwayDigestSummary | null {
  if (options.elapsedMs < AWAY_DIGEST_MIN_MS) {
    return null;
  }
  if (!options.events || options.events.length === 0) {
    return null;
  }

  // Prioritize milestone events first, then newest offline events (capped at 5)
  const sorted = [...options.events].reverse().sort((a, b) => {
    const am = a.isMilestone ? 1 : 0;
    const bm = b.isMilestone ? 1 : 0;
    return bm - am;
  });
  const highlights = sorted.slice(0, 5);
  const hasMilestone = options.events.some((e) => Boolean(e.isMilestone));

  return {
    elapsedMs: options.elapsedMs,
    durationTh: formatAwayDurationTh(options.elapsedMs),
    generationDelta: Math.max(0, options.generationDelta),
    structuresBuiltDelta: Math.max(0, options.structuresBuiltDelta),
    structuresUpgradedDelta: Math.max(0, options.structuresUpgradedDelta),
    newSeedsCount: Math.max(0, options.newSeedsCount),
    birthsDelta: Math.max(0, options.birthsDelta),
    archiveDelta: Math.max(0, options.archiveDelta),
    hasMilestone,
    highlights,
  };
}
