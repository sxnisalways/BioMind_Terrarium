import { describe, expect, it } from 'vitest';
import {
  MAX_ACTIVE_STRUCTURES,
  applyStructureWeatherDecay,
  createInitialState,
  createStructure,
  mergeAdjacentStructures,
  tryPlaceOrUpgradeStructure,
} from '../src/engine/simulation';
import { createFallbackWeather, resolveEffectiveWeather } from '../src/engine/weather';

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

describe('Structural Anti-Clutter: Merging, Spatial Ceiling & Weather Decay', () => {
  it('merges adjacent same-kind structures through Tier 1 -> Tier 2 -> Tier 3 Landmark', () => {
    const state = createInitialState(makeSeededRng(1));
    state.structures.push(
      createStructure(state, 'moss_filter_tower', 750, 'Lum-11-G0', 1, 'plateau'),
      createStructure(state, 'moss_filter_tower', 780, 'Lum-11-G0', 1, 'plateau'),
    );
    const merges1 = mergeAdjacentStructures(state);
    expect(merges1).toBe(1);
    expect(state.structures).toHaveLength(1);
    expect(state.structures[0].tier).toBe(2);

    state.structures.push(
      createStructure(state, 'moss_filter_tower', 772, 'Lum-11-G0', 2, 'plateau'),
    );
    const merges2 = mergeAdjacentStructures(state);
    expect(merges2).toBe(1);
    expect(state.structures).toHaveLength(1);
    expect(state.structures[0].tier).toBe(3);
  });

  it('caps active structures strictly at <= 24', () => {
    const state = createInitialState(makeSeededRng(2));
    const kinds = ['moss_filter_tower', 'rain_dome', 'acoustic_shrine', 'wind_arch'] as const;
    for (let i = 0; i < 32; i++) {
      tryPlaceOrUpgradeStructure(
        state,
        kinds[i % kinds.length],
        435 + (i % 12) * 85,
        'Bry-20-G1',
      );
    }
    expect(state.structures.length).toBeLessThanOrEqual(MAX_ACTIVE_STRUCTURES);
    expect(state.structures.length).toBeLessThanOrEqual(24);
  });

  it('decays unvisited structures under heavy rain / high PM2.5 into nutrient droplets', () => {
    const rng = makeSeededRng(15);
    const state = createInitialState(rng);
    state.nutrients = [];
    const structure = createStructure(state, 'wind_arch', 900, 'Syl-30-G1', 1, 'plateau');
    structure.integrity = 10;
    structure.lastVisitedSec = 0;
    state.simTimeSec = 100;
    state.structures.push(structure);

    const toxicWeather = resolveEffectiveWeather(createFallbackWeather(), 'high_pm25');
    let totalDecayed = 0;
    for (let i = 0; i < 12; i++) {
      totalDecayed += applyStructureWeatherDecay(state, 0.25, toxicWeather, rng);
    }

    expect(totalDecayed).toBe(1);
    expect(state.structures).toHaveLength(0);
    expect(state.nutrients.length).toBeGreaterThanOrEqual(3);
  });
});
