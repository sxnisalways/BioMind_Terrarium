import { describe, expect, it } from 'vitest';
import {
  MAX_ACTIVE_BOTS,
  MAX_ACTIVE_STRUCTURES,
  MAX_OFFLINE_CATCHUP_MS,
  MIN_ACTIVE_BOTS,
  applyOfflineCatchup,
  createInitialState,
} from '../src/engine/simulation';
import { createFallbackWeather } from '../src/engine/weather';

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

describe('Headless Offline Delta Catch-up (24h clamp, < 50ms budget)', () => {
  it('handles 0ms with zero simulation steps', () => {
    const state = createInitialState(makeSeededRng(1));
    const res = applyOfflineCatchup(state, 0, createFallbackWeather(), makeSeededRng(1));
    expect(res.clampedElapsedMs).toBe(0);
    expect(res.stepsRun).toBe(0);
    expect(state.tickCount).toBe(0);
  });

  it('catches up 1h cleanly while preserving population and structure invariants', () => {
    const rng = makeSeededRng(10);
    const state = createInitialState(rng);
    const res = applyOfflineCatchup(state, 60 * 60 * 1000, createFallbackWeather(), rng);
    expect(res.clampedElapsedMs).toBe(3_600_000);
    expect(res.stepsRun).toBeGreaterThan(0);
    expect(state.simTimeSec).toBeGreaterThan(100);
    expect(state.bots.length).toBeGreaterThanOrEqual(MIN_ACTIVE_BOTS);
    expect(state.bots.length).toBeLessThanOrEqual(MAX_ACTIVE_BOTS);
    expect(state.structures.length).toBeLessThanOrEqual(MAX_ACTIVE_STRUCTURES);
    expect(res.durationMs).toBeLessThan(50);
  });

  it('clamps 48h elapsed time strictly to 24h ceiling within 50ms execution budget', () => {
    const rng = makeSeededRng(2026);
    const state = createInitialState(rng);
    const res = applyOfflineCatchup(
      state,
      48 * 60 * 60 * 1000,
      createFallbackWeather(),
      rng,
    );
    expect(res.clampedElapsedMs).toBe(MAX_OFFLINE_CATCHUP_MS);
    expect(res.simulatedSec).toBe(24 * 60 * 60);
    expect(res.durationMs).toBeLessThan(50);
    expect(state.bots.length).toBeGreaterThanOrEqual(MIN_ACTIVE_BOTS);
    expect(state.bots.length).toBeLessThanOrEqual(MAX_ACTIVE_BOTS);
    expect(state.structures.length).toBeLessThanOrEqual(MAX_ACTIVE_STRUCTURES);
  });
});
