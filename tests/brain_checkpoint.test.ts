import { describe, expect, it } from 'vitest';
import {
  BRAIN_CHECKPOINT_SCHEMA,
  exportBrainCheckpoint,
  parseBrainCheckpointJson,
  serializeBrainCheckpoint,
  validateBrainCheckpoint,
} from '../src/engine/neural';
import {
  MAX_ACTIVE_BOTS,
  createBot,
  createInitialState,
  injectBrainCheckpointBot,
} from '../src/engine/simulation';

describe('Colab Brain Checkpoint Export / Import (10 -> 10 -> 4)', () => {
  it('round-trips a valid brain checkpoint JSON cleanly', () => {
    const state = createInitialState();
    const bot = state.bots[0];
    bot.fitness = 123.45;
    bot.generation = 4;

    const cp = exportBrainCheckpoint({
      genome: bot.genome,
      generation: bot.generation,
      fitness: bot.fitness,
      source: 'terrarium_best',
      notes: 'Exported for Colab RL test',
    });
    const json = serializeBrainCheckpoint(cp);
    const parsed = parseBrainCheckpointJson(json);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.checkpoint.schema).toBe(BRAIN_CHECKPOINT_SCHEMA);
    expect(parsed.checkpoint.architecture).toEqual({
      inputSize: 10,
      hiddenSize: 10,
      outputSize: 4,
      activation: 'tanh',
    });
    expect(parsed.checkpoint.genome.weights.wIH).toHaveLength(100);
    expect(parsed.checkpoint.genome.weights.bH).toHaveLength(10);
    expect(parsed.checkpoint.genome.weights.wHO).toHaveLength(40);
    expect(parsed.checkpoint.genome.weights.bO).toHaveLength(4);
  });

  it('rejects NaN, Infinity, mismatched layer shapes, and out-of-range morphology genes', () => {
    const state = createInitialState();
    const base = exportBrainCheckpoint({
      genome: state.bots[0].genome,
      generation: 2,
      fitness: 50,
    });

    // NaN weight
    const withNaN = structuredClone(base);
    withNaN.genome.weights.wIH[0] = Number.NaN;
    expect(validateBrainCheckpoint(withNaN).ok).toBe(false);

    // Infinity weight
    const withInf = structuredClone(base);
    withInf.genome.weights.wHO[3] = Number.POSITIVE_INFINITY;
    expect(validateBrainCheckpoint(withInf).ok).toBe(false);

    // Wrong architecture metadata
    const wrongArch = structuredClone(base) as unknown as Record<string, unknown>;
    wrongArch.architecture = { inputSize: 12, hiddenSize: 10, outputSize: 4, activation: 'tanh' };
    expect(validateBrainCheckpoint(wrongArch).ok).toBe(false);

    // Truncated weight array (shape mismatch)
    const badShape = structuredClone(base);
    badShape.genome.weights.wIH = badShape.genome.weights.wIH.slice(0, 50);
    expect(validateBrainCheckpoint(badShape).ok).toBe(false);

    // Invalid morphology gene (> 1)
    const badMorph = structuredClone(base);
    badMorph.genome.morphology.mossCapPotential = 1.4;
    expect(validateBrainCheckpoint(badMorph).ok).toBe(false);
  });

  it('injects Colab Upgraded bot while strictly preserving population cap <= 16 and archiving oldest/lowest-fitness', () => {
    const state = createInitialState();
    // Fill dome to ceiling (16 active bots)
    while (state.bots.length < MAX_ACTIVE_BOTS) {
      state.bots.push(createBot(state, { generation: 1, energy: 80 }));
    }
    state.bots[0].fitness = -10;
    state.bots[0].ageSec = 200;
    const doomedId = state.bots[0].id;
    const archiveBefore = state.lineageArchive.length;

    const cp = exportBrainCheckpoint({
      genome: state.bots[1].genome,
      generation: 7,
      fitness: 420,
      source: 'colab_upgraded',
    });

    const outcome = injectBrainCheckpointBot(state, cp);
    expect(state.bots.length).toBeLessThanOrEqual(MAX_ACTIVE_BOTS);
    expect(state.bots.some((b) => b.id === outcome.bot.id)).toBe(true);
    expect(outcome.bot.lineageId).toContain('Colab-');
    expect(outcome.archivedBotId).toBe(doomedId);
    expect(state.lineageArchive.length).toBe(archiveBefore + 1);
    expect(state.lineageArchive[0].id).toBe(doomedId);
    expect(state.lineageArchive[0].reason).toBe('population_cap');
  });
});
