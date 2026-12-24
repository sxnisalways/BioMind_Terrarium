import type {
  Genome,
  MorphologyGenes,
  NeuralActivationSnapshot,
  NeuralWeights,
} from './types';

export const INPUT_SIZE = 10;
export const HIDDEN_SIZE = 10;
export const OUTPUT_SIZE = 4;

export const WEIGHT_CLAMP = 4.0;

export const INPUT_LABELS = [
  'Energy',
  'Food dx',
  'Food dy',
  'Shelter dx',
  'Shelter dy',
  'Seed dx',
  'Seed dy',
  'Rain',
  'PM2.5',
  'Day Phase',
] as const;

export const OUTPUT_LABELS = [
  'Drive X',
  'Drive Y',
  'Interact/Build',
  'Rest/Shelter',
] as const;

export type RngFn = () => number;

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

function gaussianLike(rng: RngFn): number {
  // Approximate zero-mean bell curve via sum of 3 uniforms
  return (rng() + rng() + rng() - 1.5) * 1.4;
}

export function createRandomWeights(rng: RngFn = Math.random): NeuralWeights {
  const scaleIH = Math.sqrt(2 / (INPUT_SIZE + HIDDEN_SIZE)) * 1.45;
  const scaleHO = Math.sqrt(2 / (HIDDEN_SIZE + OUTPUT_SIZE)) * 1.45;

  const wIH: number[] = [];
  for (let i = 0; i < INPUT_SIZE * HIDDEN_SIZE; i++) {
    wIH.push(clamp(gaussianLike(rng) * scaleIH, -WEIGHT_CLAMP, WEIGHT_CLAMP));
  }
  const bH: number[] = [];
  for (let h = 0; h < HIDDEN_SIZE; h++) {
    bH.push(clamp((rng() - 0.5) * 0.4, -WEIGHT_CLAMP, WEIGHT_CLAMP));
  }
  const wHO: number[] = [];
  for (let i = 0; i < HIDDEN_SIZE * OUTPUT_SIZE; i++) {
    wHO.push(clamp(gaussianLike(rng) * scaleHO, -WEIGHT_CLAMP, WEIGHT_CLAMP));
  }
  const bO: number[] = [];
  for (let o = 0; o < OUTPUT_SIZE; o++) {
    bO.push(clamp((rng() - 0.5) * 0.3, -WEIGHT_CLAMP, WEIGHT_CLAMP));
  }
  return { wIH, bH, wHO, bO };
}

export function createEmptyActivation(): NeuralActivationSnapshot {
  return {
    inputs: new Array<number>(INPUT_SIZE).fill(0),
    hidden: new Array<number>(HIDDEN_SIZE).fill(0),
    outputs: new Array<number>(OUTPUT_SIZE).fill(0),
    meanHiddenAbs: 0,
  };
}

export function forwardPass(
  weights: NeuralWeights,
  rawInputs: number[],
): NeuralActivationSnapshot {
  const inputs = new Array<number>(INPUT_SIZE);
  for (let i = 0; i < INPUT_SIZE; i++) {
    inputs[i] = clamp(rawInputs[i] ?? 0, -1, 1);
  }

  const hidden = new Array<number>(HIDDEN_SIZE);
  let hiddenAbsSum = 0;
  for (let h = 0; h < HIDDEN_SIZE; h++) {
    let sum = weights.bH[h] ?? 0;
    const rowOffset = h * INPUT_SIZE;
    for (let i = 0; i < INPUT_SIZE; i++) {
      sum += (weights.wIH[rowOffset + i] ?? 0) * inputs[i];
    }
    const act = Math.tanh(sum);
    hidden[h] = act;
    hiddenAbsSum += Math.abs(act);
  }

  const outputs = new Array<number>(OUTPUT_SIZE);
  for (let o = 0; o < OUTPUT_SIZE; o++) {
    let sum = weights.bO[o] ?? 0;
    const rowOffset = o * HIDDEN_SIZE;
    for (let h = 0; h < HIDDEN_SIZE; h++) {
      sum += (weights.wHO[rowOffset + h] ?? 0) * hidden[h];
    }
    outputs[o] = Math.tanh(sum);
  }

  return {
    inputs,
    hidden,
    outputs,
    meanHiddenAbs: hiddenAbsSum / HIDDEN_SIZE,
  };
}

export function mutateWeights(
  weights: NeuralWeights,
  rate = 0.22,
  strength = 0.34,
  rng: RngFn = Math.random,
): NeuralWeights {
  const mutateArr = (arr: number[]): number[] =>
    arr.map((v) =>
      rng() < rate
        ? clamp(v + gaussianLike(rng) * strength, -WEIGHT_CLAMP, WEIGHT_CLAMP)
        : clamp(v, -WEIGHT_CLAMP, WEIGHT_CLAMP),
    );
  return {
    wIH: mutateArr(weights.wIH),
    bH: mutateArr(weights.bH),
    wHO: mutateArr(weights.wHO),
    bO: mutateArr(weights.bO),
  };
}

export function crossoverWeights(
  a: NeuralWeights,
  b: NeuralWeights,
  rng: RngFn = Math.random,
): NeuralWeights {
  const mixArr = (arrA: number[], arrB: number[]): number[] =>
    arrA.map((val, idx) =>
      clamp(rng() < 0.5 ? val : (arrB[idx] ?? val), -WEIGHT_CLAMP, WEIGHT_CLAMP),
    );
  return {
    wIH: mixArr(a.wIH, b.wIH),
    bH: mixArr(a.bH, b.bH),
    wHO: mixArr(a.wHO, b.wHO),
    bO: mixArr(a.bO, b.bO),
  };
}

const LINEAGE_SYLLABLES = ['Lum', 'Mos', 'Syl', 'Aer', 'Noc', 'Pip', 'Sol', 'Bry', 'Vey', 'Ori'];

export function createRandomLineageTag(rng: RngFn = Math.random): string {
  const a = LINEAGE_SYLLABLES[Math.floor(rng() * LINEAGE_SYLLABLES.length) % LINEAGE_SYLLABLES.length];
  const n = Math.floor(rng() * 90 + 10);
  return `${a}-${n}`;
}

export function createRandomMorphology(
  rng: RngFn = Math.random,
  minimalPrototype = true,
): MorphologyGenes {
  if (minimalPrototype) {
    return {
      bodyScale: clamp(0.18 + rng() * 0.14, 0, 1),
      hueShift: clamp(rng(), 0, 1),
      limbPotential: clamp(0.04 + rng() * 0.11, 0, 1),
      antennaePotential: clamp(0.05 + rng() * 0.11, 0, 1),
      mossCapPotential: clamp(0.03 + rng() * 0.08, 0, 1),
      acousticFinPotential: clamp(0.03 + rng() * 0.08, 0, 1),
      pincerPotential: clamp(0.03 + rng() * 0.08, 0, 1),
      biolumPotential: clamp(0.22 + rng() * 0.25, 0, 1),
    };
  }
  return {
    bodyScale: clamp(rng(), 0, 1),
    hueShift: clamp(rng(), 0, 1),
    limbPotential: clamp(rng(), 0, 1),
    antennaePotential: clamp(rng(), 0, 1),
    mossCapPotential: clamp(rng(), 0, 1),
    acousticFinPotential: clamp(rng(), 0, 1),
    pincerPotential: clamp(rng(), 0, 1),
    biolumPotential: clamp(rng(), 0, 1),
  };
}

export function createRandomGenome(
  rng: RngFn = Math.random,
  minimalPrototype = true,
): Genome {
  return {
    weights: createRandomWeights(rng),
    morphology: createRandomMorphology(rng, minimalPrototype),
    lineageTag: createRandomLineageTag(rng),
  };
}

export function cloneGenome(genome: Genome): Genome {
  return {
    weights: {
      wIH: [...genome.weights.wIH],
      bH: [...genome.weights.bH],
      wHO: [...genome.weights.wHO],
      bO: [...genome.weights.bO],
    },
    morphology: { ...genome.morphology },
    lineageTag: genome.lineageTag,
  };
}

export function mutateGenome(
  parent: Genome,
  adaptiveBias?: Partial<MorphologyGenes>,
  rate = 0.24,
  rng: RngFn = Math.random,
): Genome {
  const morph = { ...parent.morphology };
  const keys: Array<keyof MorphologyGenes> = [
    'bodyScale',
    'hueShift',
    'limbPotential',
    'antennaePotential',
    'mossCapPotential',
    'acousticFinPotential',
    'pincerPotential',
    'biolumPotential',
  ];
  for (const key of keys) {
    const bias = adaptiveBias?.[key] ?? 0;
    const delta = rng() < rate + 0.25 ? gaussianLike(rng) * 0.08 : 0;
    morph[key] = clamp(morph[key] + bias * 0.14 + delta, 0, 1);
  }
  return {
    weights: mutateWeights(parent.weights, rate, 0.3, rng),
    morphology: morph,
    lineageTag: parent.lineageTag,
  };
}

export interface FitnessParams {
  survivalSec: number;
  explorationDist: number;
  seedsCollected: number;
  structureWork: number;
  inactivitySec: number;
}

/**
 * Multi-objective fitness metric:
 * Fitness = w1*T_survival + w2*D_exploration + w3*N_seeds + w4*N_structure_work - inactivityPenalty
 */
export function computeFitness(params: FitnessParams): number {
  const w1 = 1.0;
  const w2 = 0.08;
  const w3 = 18.0;
  const w4 = 25.0;
  const inactivityPenalty =
    params.inactivitySec > 10 ? (params.inactivitySec - 10) * 1.4 : 0;
  const raw =
    w1 * Math.max(0, params.survivalSec) +
    w2 * Math.max(0, params.explorationDist) +
    w3 * Math.max(0, params.seedsCollected) +
    w4 * Math.max(0, params.structureWork) -
    inactivityPenalty;
  return Number.isFinite(raw) ? raw : 0;
}

export function isValidWeights(weights: unknown): weights is NeuralWeights {
  if (!weights || typeof weights !== 'object') return false;
  const w = weights as Record<string, unknown>;
  const checkArr = (v: unknown, expectedLen: number): boolean =>
    Array.isArray(v) &&
    v.length === expectedLen &&
    v.every((n) => typeof n === 'number' && Number.isFinite(n));
  return (
    checkArr(w.wIH, INPUT_SIZE * HIDDEN_SIZE) &&
    checkArr(w.bH, HIDDEN_SIZE) &&
    checkArr(w.wHO, HIDDEN_SIZE * OUTPUT_SIZE) &&
    checkArr(w.bO, OUTPUT_SIZE)
  );
}
