import { describe, expect, it } from 'vitest';
import { getClampedDpr } from '../src/engine/renderer';
import {
  MAX_ACTIVE_BOTS,
  MAX_LINEAGE_ARCHIVE,
  MIN_ACTIVE_BOTS,
  createBot,
  createInitialState,
  enforcePopulationBounds,
  recordLineageRetirement,
  stepSimulation,
} from '../src/engine/simulation';
import { createFallbackWeather, resolveEffectiveWeather } from '../src/engine/weather';

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

describe('Population Bounds, Weather Response & DPR Clamp', () => {
  it('enforces rigid population floor >= 3 by cloning and mutating best genome', () => {
    const rng = makeSeededRng(12);
    const state = createInitialState(rng);
    state.bestHistoricalFitness = 123;
    state.bots = [];

    enforcePopulationBounds(state, rng);
    expect(state.bots.length).toBe(MIN_ACTIVE_BOTS);
    expect(state.bots.length).toBeGreaterThanOrEqual(3);
  });

  it('enforces population ceiling <= 16 and caps lineageArchive <= 50', () => {
    const rng = makeSeededRng(99);
    const state = createInitialState(rng);

    for (let i = 0; i < 65; i++) {
      const bot = createBot(state, { generation: i % 5, rng });
      bot.fitness = i * 2;
      state.bots.push(bot);
    }

    enforcePopulationBounds(state, rng);
    expect(state.bots.length).toBeLessThanOrEqual(MAX_ACTIVE_BOTS);
    expect(state.lineageArchive.length).toBeLessThanOrEqual(MAX_LINEAGE_ARCHIVE);
    expect(state.lineageArchive.length).toBeGreaterThan(0);

    // Explicitly retiring more records keeps archive bounded at 50
    for (let i = 0; i < 20; i++) {
      recordLineageRetirement(state, state.bots[0], 'archived');
    }
    expect(state.lineageArchive.length).toBe(MAX_LINEAGE_ARCHIVE);
  });

  it('responds dynamically to Heavy Rain vs Clear Sun in basin water level', () => {
    const rng = makeSeededRng(55);
    const base = createFallbackWeather();
    const rainWeather = resolveEffectiveWeather(base, 'heavy_rain');
    const sunWeather = resolveEffectiveWeather(base, 'clear_sun');

    const rainState = createInitialState(rng);
    const sunState = createInitialState(rng);
    const startWater = rainState.waterLevel;

    for (let i = 0; i < 40; i++) {
      stepSimulation(rainState, 0.2, rainWeather, rng);
      stepSimulation(sunState, 0.2, sunWeather, rng);
    }

    expect(rainState.waterLevel).toBeGreaterThan(startWater);
    expect(sunState.waterLevel).toBeLessThan(startWater);
  });

  it('clamps devicePixelRatio strictly to [1, 2]', () => {
    expect(getClampedDpr(3)).toBe(2);
    expect(getClampedDpr(2.5)).toBe(2);
    expect(getClampedDpr(2)).toBe(2);
    expect(getClampedDpr(1.5)).toBe(1.5);
    expect(getClampedDpr(1)).toBe(1);
    expect(getClampedDpr(0.4)).toBe(1);
    expect(getClampedDpr(Number.NaN)).toBe(1);
  });
});
