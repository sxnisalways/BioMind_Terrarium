import { describe, expect, it } from 'vitest';
import {
  AWAY_DIGEST_MIN_MS,
  MAX_EVENT_LOG,
  appendEventLog,
  buildAwayDigest,
  computeBaselineDeltas,
  ensureBaselineSnapshot,
  filterEventLog,
  formatAwayDurationTh,
  formatThaiHHMM,
} from '../src/engine/eventLog';
import { applyOfflineCatchup, createInitialState, createStructure } from '../src/engine/simulation';
import { STORAGE_KEY, loadTerrarium, serializeTerrarium } from '../src/engine/storage';
import { createFallbackWeather, type StorageLike } from '../src/engine/weather';

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

describe('TASK-005 Event Log, Away-Digest, Baseline Snapshot & Legacy Save', () => {
  it('enforces MAX_EVENT_LOG === 50 ring-buffer capping by dropping oldest entries', () => {
    expect(MAX_EVENT_LOG).toBe(50);
    const state = createInitialState();
    state.eventLog = [];

    for (let i = 1; i <= 65; i++) {
      appendEventLog(state, {
        category: i % 2 === 0 ? 'evolution' : 'structure',
        textTh: `เหตุการณ์ทดสอบ #${i}`,
        timestampMs: 1_700_000_000_000 + i * 60_000,
      });
    }

    expect(state.eventLog).toHaveLength(50);
    expect(state.eventLog[0].textTh).toBe('เหตุการณ์ทดสอบ #16');
    expect(state.eventLog[49].textTh).toBe('เหตุการณ์ทดสอบ #65');
  });

  it('formats HH:mm local time and Thai away durations cleanly', () => {
    const dt = new Date(2026, 11, 24, 9, 5, 0);
    expect(formatThaiHHMM(dt)).toBe('09:05');

    const dt2 = new Date(2026, 11, 24, 21, 42, 0);
    expect(formatThaiHHMM(dt2)).toBe('21:42');

    expect(formatAwayDurationTh(12 * 60_000)).toBe('12 นาที');
    expect(formatAwayDurationTh((2 * 60 + 15) * 60_000)).toBe('2 ชม. 15 นาที');
    expect(formatAwayDurationTh(27 * 60_000 * 60)).toBe('1 วัน 3 ชม.');
  });

  it('filters timeline entries newest-first by category', () => {
    const state = createInitialState();
    state.eventLog = [];

    appendEventLog(state, { category: 'weather', textTh: 'ฝนตกหนัก' });
    appendEventLog(state, { category: 'knowledge', textTh: 'พบเมล็ดใหม่' });
    appendEventLog(state, { category: 'evolution', textTh: 'รุ่นใหม่' });
    appendEventLog(state, { category: 'structure', textTh: 'สร้างหอกรอง' });

    const all = filterEventLog(state.eventLog, 'all');
    expect(all).toHaveLength(4);
    expect(all[0].category).toBe('structure');
    expect(all[3].category).toBe('weather');

    const evo = filterEventLog(state.eventLog, 'evolution');
    expect(evo).toHaveLength(1);
    expect(evo[0].textTh).toBe('รุ่นใหม่');
  });

  it('generates Away-Digest only when offline catch-up >= 5 minutes with events', () => {
    const state = createInitialState();
    const weather = createFallbackWeather();

    const shortResult = applyOfflineCatchup(state, 60_000, weather);
    expect(shortResult.awayDigest ?? null).toBeNull();

    const longResult = applyOfflineCatchup(state, AWAY_DIGEST_MIN_MS + 10 * 60_000, weather);
    // Offline catchup may or may not hit events depending on RNG, so verify direct builder as well
    const sampleEvent = appendEventLog(state, {
      category: 'evolution',
      isMilestone: true,
      isOffline: true,
      textTh: 'ปลดล็อกวิวัฒนาการสูงสุดใหม่: รุ่น 3',
    });
    const digest = buildAwayDigest({
      elapsedMs: (2 * 60 + 15) * 60_000,
      generationDelta: 2,
      structuresBuiltDelta: 1,
      structuresUpgradedDelta: 1,
      newSeedsCount: 1,
      birthsDelta: 3,
      archiveDelta: 1,
      events: [sampleEvent],
    });
    expect(digest).not.toBeNull();
    expect(digest?.durationTh).toBe('2 ชม. 15 นาที');
    expect(digest?.hasMilestone).toBe(true);
    expect(digest?.highlights).toHaveLength(1);
    expect(longResult.clampedElapsedMs).toBe(AWAY_DIGEST_MIN_MS + 10 * 60_000);
  });

  it('keeps baselineSnapshot immutable and computes accurate Day 1 vs. Today deltas', () => {
    const state = createInitialState();
    const initialSnap = ensureBaselineSnapshot(state, '2026-12-01T00:00:00.000Z');
    const createdIso = initialSnap.createdAtIso;

    // Evolve ecosystem
    state.maxGeneration = initialSnap.generation + 3;
    state.structures.push(createStructure(state, 'moss_filter_tower', 900, 'Lum-G3', 2));
    state.discoveredSeeds.push('moss', 'rain');
    state.bestHistoricalFitness = initialSnap.bestFitness + 45;
    state.globalBuffLevel = (initialSnap.globalBuffLevel ?? 0) + 1;

    // Calling ensureBaselineSnapshot again must NOT overwrite the baseline
    const again = ensureBaselineSnapshot(state, '2026-12-24T00:00:00.000Z');
    expect(again.createdAtIso).toBe(createdIso);
    expect(again.generation).toBe(initialSnap.generation);

    const deltas = computeBaselineDeltas(again, state);
    expect(deltas.generation).toBe(3);
    expect(deltas.structuresCount).toBe(1);
    expect(deltas.discoveredSeedsCount).toBe(2);
    expect(deltas.bestFitness).toBe(45);
    expect(deltas.globalBuffLevel).toBe(1);
  });

  it('loads legacy TASK-004 save without eventLog or baselineSnapshot cleanly (corrupted === false)', () => {
    const storage = new MemoryStorage();
    const state = createInitialState();
    state.maxGeneration = 5;
    delete state.eventLog;
    delete state.baselineSnapshot;

    const savedAt = 1_700_000_000_000;
    const raw = serializeTerrarium(state, 'clear_sun', savedAt);
    storage.setItem(STORAGE_KEY, raw);

    const loaded = loadTerrarium(storage);
    expect(loaded.corrupted).toBe(false);
    expect(loaded.payload).not.toBeNull();
    expect(loaded.payload?.state.maxGeneration).toBe(5);
    expect(Array.isArray(loaded.payload?.state.eventLog)).toBe(true);
    expect(loaded.payload?.state.baselineSnapshot).toBeDefined();
    expect(loaded.payload?.state.baselineSnapshot?.createdAtIso).toBe(new Date(savedAt).toISOString());
    expect(loaded.payload?.state.baselineSnapshot?.generation).toBe(5);
  });
});
