import { describe, expect, it } from 'vitest';
import {
  HIDDEN_SIZE,
  INPUT_SIZE,
  OUTPUT_SIZE,
  WEIGHT_CLAMP,
  computeFitness,
  createRandomGenome,
  createRandomWeights,
  crossoverWeights,
  forwardPass,
  isValidWeights,
  mutateGenome,
  mutateWeights,
} from '../src/engine/neural';

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

describe('Neural Engine (10 -> 10 tanh -> 4)', () => {
  it('computes bounded finite forward propagation matching network dimensions', () => {
    const rng = makeSeededRng(42);
    const weights = createRandomWeights(rng);
    expect(isValidWeights(weights)).toBe(true);
    expect(weights.wIH).toHaveLength(INPUT_SIZE * HIDDEN_SIZE);
    expect(weights.bH).toHaveLength(HIDDEN_SIZE);
    expect(weights.wHO).toHaveLength(HIDDEN_SIZE * OUTPUT_SIZE);
    expect(weights.bO).toHaveLength(OUTPUT_SIZE);

    const out = forwardPass(weights, [0.5, -0.3, 0.9, 0.1, -0.8, 0.2, 0.4, -0.5, 0.7, 0.0]);
    expect(out.inputs).toHaveLength(INPUT_SIZE);
    expect(out.hidden).toHaveLength(HIDDEN_SIZE);
    expect(out.outputs).toHaveLength(OUTPUT_SIZE);

    for (const h of out.hidden) {
      expect(Number.isFinite(h)).toBe(true);
      expect(h).toBeGreaterThanOrEqual(-1);
      expect(h).toBeLessThanOrEqual(1);
    }
    for (const o of out.outputs) {
      expect(Number.isFinite(o)).toBe(true);
      expect(o).toBeGreaterThanOrEqual(-1);
      expect(o).toBeLessThanOrEqual(1);
    }
    const expectedMean = out.hidden.reduce((acc, v) => acc + Math.abs(v), 0) / HIDDEN_SIZE;
    expect(out.meanHiddenAbs).toBeCloseTo(expectedMean, 10);
  });

  it('mutates weights and genomes strictly within valid bounds', () => {
    const rng = makeSeededRng(108);
    const weights = createRandomWeights(rng);
    const mutated = mutateWeights(weights, 1.0, 2.5, rng);

    for (const arr of [mutated.wIH, mutated.bH, mutated.wHO, mutated.bO]) {
      for (const v of arr) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(-WEIGHT_CLAMP);
        expect(v).toBeLessThanOrEqual(WEIGHT_CLAMP);
      }
    }

    const parent = createRandomGenome(rng, true);
    const child = mutateGenome(parent, { mossCapPotential: 0.9, pincerPotential: 0.8 }, 0.8, rng);
    expect(isValidWeights(child.weights)).toBe(true);
    for (const val of Object.values(child.morphology)) {
      expect(val).toBeGreaterThanOrEqual(0);
      expect(val).toBeLessThanOrEqual(1);
    }
  });

  it('performs weight crossover without losing structural validity', () => {
    const rng = makeSeededRng(7);
    const a = createRandomWeights(rng);
    const b = createRandomWeights(rng);
    const child = crossoverWeights(a, b, rng);
    expect(isValidWeights(child)).toBe(true);
  });

  it('computes multi-objective fitness and penalizes sustained inactivity', () => {
    const activeScore = computeFitness({
      survivalSec: 40,
      explorationDist: 100,
      seedsCollected: 2,
      structureWork: 1,
      inactivitySec: 2,
    });
    const campingScore = computeFitness({
      survivalSec: 40,
      explorationDist: 100,
      seedsCollected: 2,
      structureWork: 1,
      inactivitySec: 30,
    });
    expect(activeScore).toBeGreaterThan(campingScore);
    expect(activeScore - campingScore).toBeCloseTo(20 * 1.4, 6);
  });
});
