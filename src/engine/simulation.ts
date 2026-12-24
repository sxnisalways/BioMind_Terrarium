import { mergeCustomSeeds } from '../data/seedSchema';
import {
  STARTER_SEEDS,
  createEmptySeedCounts,
  findSynergyRecipe,
  getRecipeByKind,
} from '../data/starterSeeds';
import {
  ALL_STRUCTURE_ZONES,
  BASIN_FLOOR_Y,
  DOME_CX,
  DOME_CY,
  PLATEAU_MAX_X,
  PLATEAU_MIN_X,
  WORLD_SCALE,
  ZONE_STRUCTURE_CAPS,
  clampStructureXToZone,
  clampToDome,
  getBasinWaterSurfaceY,
  getDomeInnerSpanAtY,
  getPlateauSurfaceY,
  getStructureAnchorY,
  getStructureZoneAt,
  getStructureZoneBounds,
  getZoneAt,
  getZoneExposure,
  migrateLegacyCoord,
} from './ecoZones';
import {
  cloneGenome,
  computeFitness,
  createEmptyActivation,
  createRandomGenome,
  forwardPass,
  mutateGenome,
  type BrainCheckpointV1,
  type RngFn,
} from './neural';
import {
  AWAY_DIGEST_MIN_MS,
  STRUCTURE_LABELS_TH,
  appendEventLog,
  buildAwayDigest,
  classifyWeatherEventTag,
  ensureBaselineSnapshot,
} from './eventLog';
import {
  THOUGHT_COOLDOWN_MAX_SEC,
  THOUGHT_COOLDOWN_MIN_SEC,
  deriveBotThought,
} from './thoughts';
import {
  MAX_ARCHIVE,
  MAX_BOTS,
  MAX_STRUCTURES,
  MIN_BOTS,
  type Bot,
  type CustomKnowledgeSeed,
  type FloatingSpore,
  type Genome,
  type LineageRecord,
  type NutrientDroplet,
  type OfflineCatchupResult,
  type SeedId,
  type Structure,
  type StructureKind,
  type StructureZoneId,
  type TerrariumState,
  type WeatherData,
} from './types';

export { MAX_ARCHIVE, MAX_BOTS, MAX_STRUCTURES, MIN_BOTS, ZONE_STRUCTURE_CAPS };

export const MIN_ACTIVE_BOTS = MIN_BOTS;
export const MAX_ACTIVE_BOTS = MAX_BOTS;
export const MAX_LINEAGE_ARCHIVE = MAX_ARCHIVE;
export const MAX_ACTIVE_STRUCTURES = MAX_STRUCTURES;
export const MAX_STRUCTURE_TIER = 4;
export const STRUCTURE_MERGE_DISTANCE = Math.round(48 * WORLD_SCALE);
export const STRUCTURE_MIN_SPACING = Math.round(30 * WORLD_SCALE);
export const MAX_OFFLINE_CATCHUP_MS = 24 * 60 * 60 * 1000;
export const MAX_SPORES = 14;
export const MAX_NUTRIENTS = 24;

const DEFAULT_MAX_ENERGY = 100;
const BASE_LIFESPAN_SEC = 210;

function allocId(state: TerrariumState, prefix: string): string {
  const id = `${prefix}-${state.nextEntityId}`;
  state.nextEntityId += 1;
  return id;
}

function summarizeTraits(genome: Genome): string[] {
  const traits: string[] = [];
  const m = genome.morphology;
  if (m.limbPotential >= 0.25) traits.push('Limbs');
  if (m.antennaePotential >= 0.25) traits.push('Antennae');
  if (m.mossCapPotential >= 0.25) traits.push('Moss Cap');
  if (m.acousticFinPotential >= 0.25) traits.push('Acoustic Fins');
  if (m.pincerPotential >= 0.25) traits.push('Pincers');
  if (m.biolumPotential >= 0.55) traits.push('Bright Core');
  return traits.length > 0 ? traits : ['Oval Prototype'];
}

export function createBot(
  state: TerrariumState,
  options?: {
    x?: number;
    y?: number;
    genome?: Genome;
    generation?: number;
    parentId?: string | null;
    lineageTag?: string;
    energy?: number;
    seedInherit?: SeedId[];
    rng?: RngFn;
  },
): Bot {
  const rng = options?.rng ?? Math.random;
  const x = options?.x ?? DOME_CX + (rng() - 0.5) * 320 * WORLD_SCALE;
  const surfaceY = getPlateauSurfaceY(x);
  const y = options?.y ?? surfaceY - 18 - rng() * 14;
  const clamped = clampToDome(x, y, 48);
  const genome = options?.genome
    ? cloneGenome(options.genome)
    : createRandomGenome(rng, true);
  if (options?.lineageTag) {
    genome.lineageTag = options.lineageTag;
  }
  const generation = options?.generation ?? 0;
  const id = allocId(state, 'bot');
  const lineageId = `${genome.lineageTag}-G${generation}`;
  const energy = options?.energy ?? 82;

  return {
    id,
    lineageId,
    parentId: options?.parentId ?? null,
    generation,
    x: clamped.x,
    y: clamped.y,
    vx: (rng() - 0.5) * 14,
    vy: 0,
    energy,
    maxEnergy: DEFAULT_MAX_ENERGY,
    ageSec: 0,
    maxLifespanSec: BASE_LIFESPAN_SEC + rng() * 90 + generation * 8,
    survivalSec: 0,
    explorationDist: 0,
    inactivitySec: 0,
    seedsCollected: options?.seedInherit ? [...options.seedInherit.slice(-2)] : [],
    seedCountTotal: 0,
    structureWork: 0,
    fitness: 0,
    reproCooldownSec: 26 + rng() * 14,
    zone: getZoneAt(clamped.x, clamped.y),
    facing: rng() < 0.5 ? -1 : 1,
    walkPhase: rng() * Math.PI * 2,
    genome,
    experience: {
      movementAccum: 0,
      pm25Adapted: 0,
      soundExposed: 0,
      rainAdapted: 0,
      buildExperience: 0,
      curiosityScore: 0,
    },
    lastActivation: createEmptyActivation(),
    birthTimeSec: state.simTimeSec,
  };
}

function pickWeightedSeedId(state: TerrariumState, rng: RngFn): SeedId {
  const custom = state.customSeeds ?? [];
  if (custom.length === 0) {
    return STARTER_SEEDS[Math.floor(rng() * STARTER_SEEDS.length) % STARTER_SEEDS.length].id;
  }
  const starterWeight = STARTER_SEEDS.length * 0.55;
  const customWeightSum = custom.reduce((acc, s) => acc + Math.max(0.1, s.weight), 0);
  const roll = rng() * (starterWeight + customWeightSum);
  if (roll < starterWeight) {
    return STARTER_SEEDS[Math.floor(rng() * STARTER_SEEDS.length) % STARTER_SEEDS.length].id;
  }
  let cursor = starterWeight;
  for (const s of custom) {
    cursor += Math.max(0.1, s.weight);
    if (roll <= cursor) {
      return s.id;
    }
  }
  return custom[custom.length - 1].id;
}

export function spawnSpore(
  state: TerrariumState,
  rng: RngFn = Math.random,
  explicitSeedId?: SeedId,
  fromTopCanopy = false,
): FloatingSpore {
  const seedId = explicitSeedId ?? pickWeightedSeedId(state, rng);
  const x = DOME_CX + (rng() - 0.5) * (fromTopCanopy ? 480 : 560) * WORLD_SCALE;
  const y = (fromTopCanopy ? 128 + rng() * 68 : 148 + rng() * 140) * WORLD_SCALE;
  const clamped = clampToDome(x, y, 56);
  return {
    id: allocId(state, 'spore'),
    seedId,
    x: clamped.x,
    y: clamped.y,
    vx: (rng() - 0.5) * 18,
    vy: fromTopCanopy ? 18 + rng() * 14 : 9 + rng() * 10,
    swayOffset: rng() * Math.PI * 2,
    ageSec: 0,
  };
}

export function spawnNutrient(
  state: TerrariumState,
  x?: number,
  y?: number,
  energyValue = 22,
  rng: RngFn = Math.random,
): NutrientDroplet {
  const nx = x ?? PLATEAU_MIN_X + 90 + rng() * (PLATEAU_MAX_X - PLATEAU_MIN_X - 180);
  const ny = y ?? getPlateauSurfaceY(nx) - 10 - rng() * 16;
  const clamped = clampToDome(nx, ny, 48);
  return {
    id: allocId(state, 'nut'),
    x: clamped.x,
    y: clamped.y,
    vx: (rng() - 0.5) * 4,
    vy: 0,
    energyValue,
    ageSec: 0,
  };
}

export function createInitialState(rng: RngFn = Math.random): TerrariumState {
  const state: TerrariumState = {
    simTimeSec: 0,
    tickCount: 0,
    waterLevel: 0.42,
    bots: [],
    spores: [],
    nutrients: [],
    structures: [],
    lineageArchive: [],
    discoveredSeeds: [],
    seedCollectionCounts: createEmptySeedCounts(),
    bestHistoricalGenome: null,
    bestHistoricalFitness: 0,
    maxGeneration: 0,
    totalBirths: 0,
    totalMerges: 0,
    totalDecays: 0,
    nextEntityId: 1,
    sporeSpawnTimer: 3.5,
    nutrientSpawnTimer: 4.0,
    soundPulseTimer: 0,
    globalBuffLevel: 0,
    filterBonus: 0,
    waterRetentionBonus: 0,
    worldScale: WORLD_SCALE,
  };

  // Seed 5 initial Gen-0 minimal oval prototypes spread across the expanded 1.5x Moss Plateau
  const startXs = [415, 510, 600, 690, 785].map((lx) => Math.round(lx * WORLD_SCALE));
  for (const sx of startXs) {
    const bot = createBot(state, {
      x: sx + (rng() - 0.5) * 28,
      generation: 0,
      energy: 86,
      rng,
    });
    state.bots.push(bot);
    state.totalBirths += 1;
  }
  state.bestHistoricalGenome = cloneGenome(state.bots[0].genome);

  // Start with gentle floating spores & nutrient motes for immediate visual life
  for (let i = 0; i < 5; i++) {
    state.spores.push(spawnSpore(state, rng));
  }
  for (let i = 0; i < 8; i++) {
    state.nutrients.push(spawnNutrient(state, undefined, undefined, 24, rng));
  }

  state.eventLog = [];
  ensureBaselineSnapshot(state);
  appendEventLog(state, {
    category: 'evolution',
    textTh: `เริ่มต้นโดมใหม่พร้อมบอทรุ่น 0 จำนวน ${state.bots.length} ตัว`,
  });

  return state;
}

export function recordLineageRetirement(
  state: TerrariumState,
  bot: Bot,
  reason: LineageRecord['reason'],
): void {
  if (bot.fitness >= state.bestHistoricalFitness || !state.bestHistoricalGenome) {
    state.bestHistoricalFitness = Math.max(state.bestHistoricalFitness, bot.fitness);
    state.bestHistoricalGenome = cloneGenome(bot.genome);
  }
  const entry: LineageRecord = {
    id: bot.id,
    lineageId: bot.lineageId,
    generation: bot.generation,
    parentId: bot.parentId,
    fitness: bot.fitness,
    survivalSec: bot.survivalSec,
    seedCountTotal: bot.seedCountTotal,
    structureWork: bot.structureWork,
    seedsCollected: [...bot.seedsCollected],
    retiredAtSec: state.simTimeSec,
    reason,
    dominantTraits: summarizeTraits(bot.genome),
    genome: cloneGenome(bot.genome),
  };
  state.lineageArchive.unshift(entry);
  if (state.lineageArchive.length > MAX_LINEAGE_ARCHIVE) {
    state.lineageArchive.length = MAX_LINEAGE_ARCHIVE;
  }
  const reasonTh =
    reason === 'age'
      ? 'หมดอายุขัย'
      : reason === 'energy'
        ? 'พลังงานหมด'
        : 'หมุนเวียนรุ่น';
  appendEventLog(state, {
    category: 'evolution',
    textTh: `${bot.lineageId} เกษียณเข้าคลังสายพันธุ์ (${reasonTh})`,
  });
}

export function enforcePopulationBounds(state: TerrariumState, rng: RngFn = Math.random): {
  birthsDelta: number;
  archiveDelta: number;
} {
  let birthsDelta = 0;
  let archiveDelta = 0;

  // Update best historical genome from active bots
  for (const bot of state.bots) {
    if (bot.fitness > state.bestHistoricalFitness || !state.bestHistoricalGenome) {
      state.bestHistoricalFitness = bot.fitness;
      state.bestHistoricalGenome = cloneGenome(bot.genome);
    }
    if (bot.generation > state.maxGeneration) {
      state.maxGeneration = bot.generation;
      appendEventLog(state, {
        category: 'evolution',
        isMilestone: true,
        textTh: `ปลดล็อกวิวัฒนาการสูงสุดใหม่: รุ่น ${bot.generation}`,
      });
    }
  }

  // Ceiling enforcement: retire lowest-fitness / oldest until <= 16
  while (state.bots.length > MAX_ACTIVE_BOTS) {
    let worstIdx = 0;
    let worstScore = Number.POSITIVE_INFINITY;
    for (let i = 0; i < state.bots.length; i++) {
      const b = state.bots[i];
      const retentionScore = b.fitness - b.ageSec * 0.15;
      if (retentionScore < worstScore) {
        worstScore = retentionScore;
        worstIdx = i;
      }
    }
    const [retired] = state.bots.splice(worstIdx, 1);
    recordLineageRetirement(state, retired, 'population_cap');
    archiveDelta += 1;
  }

  // Floor enforcement: rigid >= 3 clones & mutates best historical survivor genome
  while (state.bots.length < MIN_ACTIVE_BOTS) {
    const sourceGenome = state.bestHistoricalGenome ?? createRandomGenome(rng, true);
    const parentGen =
      state.bots.length > 0
        ? Math.max(...state.bots.map((b) => b.generation))
        : state.maxGeneration;
    const nextGen = parentGen + 1;
    const mutated = mutateGenome(sourceGenome, undefined, 0.28, rng);
    const x = DOME_CX + (rng() - 0.5) * 280;
    const child = createBot(state, {
      x,
      genome: mutated,
      generation: nextGen,
      parentId: state.lineageArchive[0]?.id ?? null,
      energy: 78,
      rng,
    });
    state.bots.push(child);
    state.totalBirths += 1;
    birthsDelta += 1;
    if (child.generation > state.maxGeneration) {
      state.maxGeneration = child.generation;
      appendEventLog(state, {
        category: 'evolution',
        isMilestone: true,
        textTh: `ปลดล็อกวิวัฒนาการสูงสุดใหม่: รุ่น ${child.generation}`,
      });
    } else {
      appendEventLog(state, {
        category: 'evolution',
        textTh: `ถือกำเนิดสายพันธุ์ฟื้นฟู ${child.lineageId}`,
      });
    }
  }

  return { birthsDelta, archiveDelta };
}

export function getStructureZoneCounts(state: TerrariumState): Record<StructureZoneId, number> {
  const counts: Record<StructureZoneId, number> = {
    left_ledge: 0,
    plateau: 0,
    right_ledge: 0,
    basin_underground: 0,
  };
  for (const s of state.structures) {
    const z = s.zone ?? getStructureZoneAt(s.x, s.y);
    counts[z] += 1;
  }
  return counts;
}

export function grantGlobalEcosystemBuff(state: TerrariumState): number {
  const nextLevel = (state.globalBuffLevel ?? 0) + 1;
  state.globalBuffLevel = nextLevel;
  state.filterBonus = Math.min(0.6, (state.filterBonus ?? 0) + 0.03);
  state.waterRetentionBonus = Math.min(0.6, (state.waterRetentionBonus ?? 0) + 0.03);
  appendEventLog(state, {
    category: 'structure',
    isMilestone: true,
    textTh: `ปลดล็อกบัฟระบบนิเวศระดับ ${nextLevel}`,
  });
  return nextLevel;
}

function findAvailableXInZone(
  state: TerrariumState,
  zone: StructureZoneId,
  preferredX: number,
): number {
  const bounds = getStructureZoneBounds(zone);
  const clamped = clampStructureXToZone(zone, preferredX);
  const existing = state.structures.filter(
    (s) => (s.zone ?? getStructureZoneAt(s.x, s.y)) === zone,
  );
  if (existing.every((s) => Math.abs(s.x - clamped) >= STRUCTURE_MIN_SPACING)) {
    return clamped;
  }
  const cap = ZONE_STRUCTURE_CAPS[zone];
  const slots = Math.max(cap, 4);
  let bestX = clamped;
  let bestMinDist = -1;
  for (let i = 0; i < slots; i++) {
    const candidate =
      bounds.minX + ((bounds.maxX - bounds.minX) * (i + 0.5)) / slots;
    const minDist = existing.reduce(
      (acc, s) => Math.min(acc, Math.abs(s.x - candidate)),
      Number.POSITIVE_INFINITY,
    );
    if (minDist > bestMinDist) {
      bestMinDist = minDist;
      bestX = candidate;
    }
  }
  return bestX;
}

export function createStructure(
  state: TerrariumState,
  kind: StructureKind,
  x: number,
  builderLineageId: string,
  tier: 1 | 2 | 3 | 4 = 1,
  zone: StructureZoneId = 'plateau',
): Structure {
  const clampedX = clampStructureXToZone(zone, x);
  const y = getStructureAnchorY(zone, clampedX, state.waterLevel);
  const maxIntegrity = 100 + (tier - 1) * 45;
  return {
    id: allocId(state, 'str'),
    kind,
    x: clampedX,
    y,
    tier,
    zone,
    integrity: maxIntegrity,
    maxIntegrity,
    lastVisitedSec: state.simTimeSec,
    createdAtSec: state.simTimeSec,
    builderLineageId,
    pulsePhase: 0,
  };
}

/**
 * Compound upgrade merging: adjacent same-kind structures in the same zone fuse
 * Tier 1 -> Tier 2 -> Tier 3 -> Tier 4 Master, and global spatial ceiling caps count <= 24.
 */
export function mergeAdjacentStructures(state: TerrariumState): number {
  if (state.structures.length < 2) return 0;
  let merges = 0;
  let mergedInPass = true;
  let guard = 0;

  while (mergedInPass && guard < 24) {
    mergedInPass = false;
    guard += 1;
    for (let i = 0; i < state.structures.length; i++) {
      const a = state.structures[i];
      const zoneA = a.zone ?? getStructureZoneAt(a.x, a.y);
      a.zone = zoneA;
      for (let j = i + 1; j < state.structures.length; j++) {
        const b = state.structures[j];
        const zoneB = b.zone ?? getStructureZoneAt(b.x, b.y);
        b.zone = zoneB;
        if (a.kind !== b.kind || zoneA !== zoneB) continue;
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (
          dist <= STRUCTURE_MERGE_DISTANCE &&
          (a.tier < MAX_STRUCTURE_TIER || b.tier < MAX_STRUCTURE_TIER)
        ) {
          const nextTier = Math.min(
            MAX_STRUCTURE_TIER,
            Math.max(a.tier, b.tier) + 1,
          ) as 1 | 2 | 3 | 4;
          a.tier = nextTier;
          a.x = clampStructureXToZone(zoneA, (a.x + b.x) * 0.5);
          a.y = getStructureAnchorY(zoneA, a.x, state.waterLevel);
          a.maxIntegrity = 100 + (nextTier - 1) * 45;
          a.integrity = Math.min(a.maxIntegrity, Math.max(a.integrity, b.integrity) + 55);
          a.lastVisitedSec = state.simTimeSec;
          state.structures.splice(j, 1);
          merges += 1;
          state.totalMerges += 1;
          appendEventLog(state, {
            category: 'structure',
            isMilestone: nextTier === MAX_STRUCTURE_TIER,
            textTh:
              nextTier === MAX_STRUCTURE_TIER
                ? `ผสาน ${STRUCTURE_LABELS_TH[a.kind]} สู่ระดับ Master (T4)`
                : `ผสาน ${STRUCTURE_LABELS_TH[a.kind]} เป็นระดับ T${nextTier}`,
          });
          mergedInPass = true;
          break;
        }
      }
      if (mergedInPass) break;
    }
  }

  // Enforce per-zone budgets (4 / 8 / 4 / 8)
  for (const zone of ALL_STRUCTURE_ZONES) {
    const cap = ZONE_STRUCTURE_CAPS[zone];
    while (true) {
      const indices: number[] = [];
      for (let i = 0; i < state.structures.length; i++) {
        const z = state.structures[i].zone ?? getStructureZoneAt(state.structures[i].x, state.structures[i].y);
        if (z === zone) indices.push(i);
      }
      if (indices.length <= cap) break;
      let worstIdx = indices[0];
      let worstScore = Number.POSITIVE_INFINITY;
      for (const idx of indices) {
        const s = state.structures[idx];
        const score = s.integrity + s.tier * 30;
        if (score < worstScore) {
          worstScore = score;
          worstIdx = idx;
        }
      }
      const [removed] = state.structures.splice(worstIdx, 1);
      state.nutrients.push(spawnNutrient(state, removed.x, removed.y - 14, 24));
    }
  }

  // Enforce global spatial ceiling of 24 active structures
  while (state.structures.length > MAX_ACTIVE_STRUCTURES) {
    let lowestIdx = 0;
    let lowestIntegrity = Number.POSITIVE_INFINITY;
    for (let i = 0; i < state.structures.length; i++) {
      const s = state.structures[i];
      const score = s.integrity + s.tier * 30;
      if (score < lowestIntegrity) {
        lowestIntegrity = score;
        lowestIdx = i;
      }
    }
    const [removed] = state.structures.splice(lowestIdx, 1);
    state.nutrients.push(spawnNutrient(state, removed.x, removed.y - 14, 24));
  }

  return merges;
}

export function tryPlaceOrUpgradeStructure(
  state: TerrariumState,
  kind: StructureKind,
  x: number,
  builderLineageId: string,
  preferredZone?: StructureZoneId,
): Structure | null {
  const zoneCounts = getStructureZoneCounts(state);
  let targetZone: StructureZoneId = preferredZone ?? 'plateau';

  if (!preferredZone) {
    // Distribute organically across zones based on x / structure kind if plateau fills
    const inferred: StructureZoneId =
      x < DOME_CX - 280 * WORLD_SCALE
        ? 'left_ledge'
        : x > DOME_CX + 280 * WORLD_SCALE
          ? 'right_ledge'
          : kind === 'moss_filter_tower' || kind === 'rain_dome'
            ? zoneCounts.plateau < ZONE_STRUCTURE_CAPS.plateau
              ? 'plateau'
              : 'basin_underground'
            : 'plateau';
    targetZone = inferred;
  }

  const targetX = clampStructureXToZone(targetZone, x);
  const nearSame = state.structures.find(
    (s) =>
      s.kind === kind &&
      (s.zone ?? getStructureZoneAt(s.x, s.y)) === targetZone &&
      Math.abs(s.x - targetX) <= STRUCTURE_MERGE_DISTANCE,
  );
  if (nearSame) {
    if (nearSame.tier < MAX_STRUCTURE_TIER) {
      nearSame.tier = (nearSame.tier + 1) as 1 | 2 | 3 | 4;
      nearSame.maxIntegrity = 100 + (nearSame.tier - 1) * 45;
      nearSame.integrity = nearSame.maxIntegrity;
      state.totalMerges += 1;
      appendEventLog(state, {
        category: 'structure',
        isMilestone: nearSame.tier === MAX_STRUCTURE_TIER,
        textTh:
          nearSame.tier === MAX_STRUCTURE_TIER
            ? `อัปเกรด ${STRUCTURE_LABELS_TH[nearSame.kind]} สู่ระดับ Master (T4)`
            : `อัปเกรด ${STRUCTURE_LABELS_TH[nearSame.kind]} เป็นระดับ T${nearSame.tier}`,
      });
    } else {
      nearSame.integrity = Math.min(nearSame.maxIntegrity, nearSame.integrity + 35);
      grantGlobalEcosystemBuff(state);
    }
    nearSame.lastVisitedSec = state.simTimeSec;
    return nearSame;
  }

  // If preferred zone is full (when caller did not lock explicitly to an already-full zone)
  // look for another zone with remaining capacity as long as global cap < 24.
  if (
    state.structures.length < MAX_ACTIVE_STRUCTURES &&
    zoneCounts[targetZone] >= ZONE_STRUCTURE_CAPS[targetZone] &&
    !preferredZone
  ) {
    const openZone = ALL_STRUCTURE_ZONES.find(
      (z) => zoneCounts[z] < ZONE_STRUCTURE_CAPS[z],
    );
    if (openZone) {
      targetZone = openZone;
    }
  }

  // Zero-Wasted-Knowledge Overflow Loop: zone full or global 24 cap reached
  if (
    state.structures.length >= MAX_ACTIVE_STRUCTURES ||
    zoneCounts[targetZone] >= ZONE_STRUCTURE_CAPS[targetZone]
  ) {
    const upgradableSame = state.structures.find(
      (s) =>
        s.kind === kind &&
        (preferredZone ? (s.zone ?? getStructureZoneAt(s.x, s.y)) === preferredZone : true) &&
        s.tier < MAX_STRUCTURE_TIER,
    );
    if (upgradableSame) {
      upgradableSame.tier = (upgradableSame.tier + 1) as 1 | 2 | 3 | 4;
      upgradableSame.maxIntegrity = 100 + (upgradableSame.tier - 1) * 45;
      upgradableSame.integrity = upgradableSame.maxIntegrity;
      upgradableSame.lastVisitedSec = state.simTimeSec;
      state.totalMerges += 1;
      appendEventLog(state, {
        category: 'structure',
        isMilestone: upgradableSame.tier === MAX_STRUCTURE_TIER,
        textTh:
          upgradableSame.tier === MAX_STRUCTURE_TIER
            ? `อัปเกรด ${STRUCTURE_LABELS_TH[upgradableSame.kind]} สู่ระดับ Master (T4)`
            : `อัปเกรด ${STRUCTURE_LABELS_TH[upgradableSame.kind]} เป็นระดับ T${upgradableSame.tier}`,
      });
      return upgradableSame;
    }

    const upgradableAny = state.structures.find(
      (s) => s.tier < MAX_STRUCTURE_TIER,
    );
    if (upgradableAny && !preferredZone) {
      upgradableAny.tier = (upgradableAny.tier + 1) as 1 | 2 | 3 | 4;
      upgradableAny.maxIntegrity = 100 + (upgradableAny.tier - 1) * 45;
      upgradableAny.integrity = upgradableAny.maxIntegrity;
      upgradableAny.lastVisitedSec = state.simTimeSec;
      state.totalMerges += 1;
      appendEventLog(state, {
        category: 'structure',
        isMilestone: upgradableAny.tier === MAX_STRUCTURE_TIER,
        textTh:
          upgradableAny.tier === MAX_STRUCTURE_TIER
            ? `อัปเกรด ${STRUCTURE_LABELS_TH[upgradableAny.kind]} สู่ระดับ Master (T4)`
            : `อัปเกรด ${STRUCTURE_LABELS_TH[upgradableAny.kind]} เป็นระดับ T${upgradableAny.tier}`,
      });
      return upgradableAny;
    }

    // All slots full and max tier reached -> convert into permanent global ecosystem buff
    grantGlobalEcosystemBuff(state);
    const refreshed =
      state.structures.find((s) => s.kind === kind) ?? state.structures[0] ?? null;
    if (refreshed) {
      refreshed.integrity = refreshed.maxIntegrity;
      refreshed.lastVisitedSec = state.simTimeSec;
    }
    return refreshed;
  }

  const placedX = findAvailableXInZone(state, targetZone, targetX);
  const created = createStructure(state, kind, placedX, builderLineageId, 1, targetZone);
  state.structures.push(created);
  appendEventLog(state, {
    category: 'structure',
    textTh: `สร้าง ${STRUCTURE_LABELS_TH[kind]} โดย ${builderLineageId}`,
  });
  mergeAdjacentStructures(state);
  return created;
}

/**
 * Structures left unvisited degrade under torrential rain or high PM2.5 toxicity,
 * breaking down into elemental nutrient droplets consumed by passing prototypes.
 */
export function applyStructureWeatherDecay(
  state: TerrariumState,
  dt: number,
  weather: WeatherData,
  rng: RngFn = Math.random,
): number {
  let decayedCount = 0;
  const rainStress = Math.max(0, (weather.precipitationMm - 2.0) * 0.28);
  const pm25Stress = Math.max(0, (weather.pm25 - 35) * 0.025);
  const passiveStress = 0.08;

  for (let i = state.structures.length - 1; i >= 0; i--) {
    const s = state.structures[i];
    s.pulsePhase += dt * (s.kind === 'acoustic_shrine' ? 1.8 : 1.0);
    const unvisitedSec = state.simTimeSec - s.lastVisitedSec;
    const unvisitedFactor = unvisitedSec > 18 ? Math.min(2.6, 1 + (unvisitedSec - 18) / 40) : 0.35;

    let kindMitigation = 1.0;
    if (s.kind === 'rain_dome' && rainStress > 0) kindMitigation = 0.4;
    if (s.kind === 'moss_filter_tower' && pm25Stress > 0) kindMitigation = 0.4;

    const decayRate = (passiveStress + (rainStress + pm25Stress) * kindMitigation) * unvisitedFactor;
    s.integrity -= decayRate * dt;

    if (s.integrity <= 0) {
      const drops = 2 + s.tier;
      for (let d = 0; d < drops; d++) {
        if (state.nutrients.length < MAX_NUTRIENTS + 6) {
          state.nutrients.push(
            spawnNutrient(
              state,
              s.x + (rng() - 0.5) * 44,
              s.y - 10 - rng() * 14,
              26,
              rng,
            ),
          );
        }
      }
      state.structures.splice(i, 1);
      decayedCount += 1;
      state.totalDecays += 1;
    }
  }

  return decayedCount;
}

function nearestEntity<T extends { x: number; y: number }>(
  list: T[],
  x: number,
  y: number,
): T | null {
  let best: T | null = null;
  let bestDistSq = Number.POSITIVE_INFINITY;
  for (const item of list) {
    const dx = item.x - x;
    const dy = item.y - y;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = item;
    }
  }
  return best;
}

function normDelta(val: number, scale: number): number {
  return Math.max(-1, Math.min(1, val / scale));
}

export function stepSimulation(
  state: TerrariumState,
  rawDt: number,
  weather: WeatherData,
  rng: RngFn = Math.random,
): void {
  const dt = Math.max(0.001, Math.min(0.25, rawDt));
  state.simTimeSec += dt;
  state.tickCount += 1;

  // Record significant weather shift in Thai timeline log
  const weatherShift = classifyWeatherEventTag(weather);
  if (weatherShift && weatherShift.tag !== state.lastWeatherTag) {
    state.lastWeatherTag = weatherShift.tag;
    appendEventLog(state, {
      category: 'weather',
      textTh: weatherShift.textTh,
    });
  }

  // Dynamic Underground Root Basin water level
  const hasRainDome = state.structures.some((s) => s.kind === 'rain_dome');
  const rainGain = weather.precipitationMm * 0.0032 + (hasRainDome ? 0.0018 : 0);
  const retentionFactor = Math.max(0.35, 1 - (state.waterRetentionBonus ?? 0));
  const evaporation =
    weather.precipitationMm < 0.2
      ? (0.0016 + (weather.isDay ? 0.001 : 0)) * retentionFactor
      : 0;
  state.waterLevel = Math.max(0.15, Math.min(1.0, state.waterLevel + (rainGain - evaporation) * dt));

  // Spawn drifting Knowledge Seed spores in Sky Canopy
  state.sporeSpawnTimer -= dt;
  if (state.sporeSpawnTimer <= 0 && state.spores.length < MAX_SPORES) {
    state.spores.push(spawnSpore(state, rng));
    state.sporeSpawnTimer = 5.5 + rng() * 4.5;
  }

  // Spawn organic nutrient droplets across Central Moss Plateau
  state.nutrientSpawnTimer -= dt;
  if (state.nutrientSpawnTimer <= 0 && state.nutrients.length < MAX_NUTRIENTS) {
    state.nutrients.push(spawnNutrient(state, undefined, undefined, 24, rng));
    state.nutrientSpawnTimer = 4.2 + rng() * 3.8;
  }

  // Drift floating spores downward with wind sway
  const windPush = (weather.windSpeedKmh - 8) * 0.55;
  for (let i = state.spores.length - 1; i >= 0; i--) {
    const sp = state.spores[i];
    sp.ageSec += dt;
    sp.x += (sp.vx + windPush + Math.sin(state.simTimeSec * 1.4 + sp.swayOffset) * 14) * dt;
    sp.y += sp.vy * dt;
    const plateauY = getPlateauSurfaceY(sp.x) - 14;
    if (sp.y > plateauY) {
      sp.y = plateauY;
      sp.vy = Math.sin(state.simTimeSec * 2 + sp.swayOffset) * 2.5;
      sp.vx *= 0.96;
    }
    const c = clampToDome(sp.x, sp.y, 44);
    if (c.clamped) {
      sp.x = c.x;
      sp.vx *= -0.7;
    }
    if (sp.ageSec > 95) {
      state.spores.splice(i, 1);
    }
  }

  // Settle nutrient droplets softly onto the plateau
  for (let i = state.nutrients.length - 1; i >= 0; i--) {
    const n = state.nutrients[i];
    n.ageSec += dt;
    const surfaceY = getPlateauSurfaceY(n.x) - 7;
    if (n.y < surfaceY) {
      n.vy = Math.min(48, n.vy + 40 * dt);
      n.y += n.vy * dt;
      if (n.y >= surfaceY) {
        n.y = surfaceY;
        n.vy = 0;
      }
    }
    n.x += n.vx * dt;
    n.vx *= 0.94;
    if (n.ageSec > 110) {
      state.nutrients.splice(i, 1);
    }
  }

  // Periodic acoustic shrine aura pulse timer
  state.soundPulseTimer += dt;
  const hasSoundShrine = state.structures.some((s) => s.kind === 'acoustic_shrine');

  // Step each active bot
  const rainNorm = Math.min(1, weather.precipitationMm / 12);
  const pm25Norm = Math.min(1, weather.pm25 / 120);
  const newChildren: Bot[] = [];

  for (let i = state.bots.length - 1; i >= 0; i--) {
    const bot = state.bots[i];
    bot.ageSec += dt;
    bot.survivalSec += dt;
    bot.reproCooldownSec = Math.max(0, bot.reproCooldownSec - dt);

    // Sensory extraction (10 normalized channels)
    const food = nearestEntity(state.nutrients, bot.x, bot.y);
    const spore = nearestEntity(state.spores, bot.x, bot.y);
    const shelter = nearestEntity(state.structures, bot.x, bot.y);
    const shelterTargetX = shelter ? shelter.x : DOME_CX;
    const shelterTargetY = shelter ? shelter.y - 18 : 795;

    const inputs = [
      (bot.energy / bot.maxEnergy) * 2 - 1,
      food ? normDelta(food.x - bot.x, 300) : 0,
      food ? normDelta(food.y - bot.y, 260) : 0,
      normDelta(shelterTargetX - bot.x, 300),
      normDelta(shelterTargetY - bot.y, 260),
      spore ? normDelta(spore.x - bot.x, 320) : 0,
      spore ? normDelta(spore.y - bot.y, 260) : 0,
      rainNorm * 2 - 1,
      pm25Norm * 2 - 1,
      Math.sin(weather.solarPhase * Math.PI * 2),
    ];

    const activation = forwardPass(bot.genome.weights, inputs);
    bot.lastActivation = activation;

    const [driveX, driveY, interactSignal, restSignal] = activation.outputs;

    // Gentle attraction to nearby food or spore so learning creatures look alive and purposeful
    let seekX = 0;
    let seekY = 0;
    if (food && bot.energy < 82) {
      const dx = food.x - bot.x;
      const dy = food.y - bot.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < 220) {
        seekX += (dx / dist) * 0.42;
        seekY += (dy / dist) * 0.25;
      }
    }
    if (spore && (interactSignal > -0.25 || bot.genome.morphology.antennaePotential > 0.25)) {
      const dx = spore.x - bot.x;
      const dy = spore.y - bot.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < 210) {
        seekX += (dx / dist) * 0.35;
        seekY += (dy / dist) * 0.28;
      }
    }

    const mobilityFactor = 1.0 + bot.genome.morphology.limbPotential * 0.5;
    const isResting = restSignal > 0.55 && bot.zone === 'basin';
    const targetVx = (driveX * 0.8 + seekX + (rng() - 0.5) * 0.14) * 58 * mobilityFactor * (isResting ? 0.35 : 1);
    const targetVy = (driveY * 0.65 + seekY + (rng() - 0.5) * 0.08) * 32 * (isResting ? 0.35 : 1);

    bot.vx += (targetVx - bot.vx) * Math.min(1, dt * 3.8);
    bot.vy += (targetVy - bot.vy) * Math.min(1, dt * 3.2);

    // Subtle ground gravity so prototypes tend to hop/walk across the moss plateau
    // while buoyant evolved organisms occasionally drift upward toward ledges & spores.
    const buoyancy = bot.genome.morphology.acousticFinPotential * 0.55 + (spore && spore.y < bot.y - 25 ? 0.35 : 0);
    const floorY = getPlateauSurfaceY(bot.x) - 16;
    const basinWaterY = getBasinWaterSurfaceY(state.waterLevel) - 10;

    let nextX = bot.x + bot.vx * dt;
    let nextY = bot.y + bot.vy * dt;

    if (nextY < floorY - 30 && buoyancy < 0.4) {
      nextY += 16 * dt;
    }

    // Clamp cleanly inside glass bio-dome cross-section
    const span = getDomeInnerSpanAtY(nextY, 44);
    if (nextX < span.minX) {
      nextX = span.minX;
      bot.vx = Math.abs(bot.vx) * 0.65;
    } else if (nextX > span.maxX) {
      nextX = span.maxX;
      bot.vx = -Math.abs(bot.vx) * 0.65;
    }

    // Keep within vertical biome range (Sky floor .. Basin floor)
    nextY = Math.max(
      Math.round(155 * WORLD_SCALE),
      Math.min(BASIN_FLOOR_Y - Math.round(26 * WORLD_SCALE), Math.max(nextY, DOME_CY - Math.round(355 * WORLD_SCALE))),
    );
    if (nextY > basinWaterY && Math.abs(nextX - DOME_CX) < Math.round(190 * WORLD_SCALE)) {
      // Float serenely near water surface in Underground Root Basin
      nextY = Math.min(nextY, basinWaterY + 14);
    }

    const domeCheck = clampToDome(nextX, nextY, Math.round(44 * WORLD_SCALE));
    nextX = domeCheck.x;
    nextY = domeCheck.y;

    const moved = Math.hypot(nextX - bot.x, nextY - bot.y);
    bot.x = nextX;
    bot.y = nextY;
    bot.zone = getZoneAt(bot.x, bot.y);
    if (Math.abs(bot.vx) > 2) {
      bot.facing = bot.vx >= 0 ? 1 : -1;
    }
    bot.walkPhase += dt * (2.6 + Math.min(10, Math.abs(bot.vx) * 0.14));

    if (moved > 0.2) {
      bot.explorationDist += moved;
      bot.inactivitySec = Math.max(0, bot.inactivitySec - dt * 1.6);
      bot.experience.movementAccum += moved * 0.002;
      bot.genome.morphology.limbPotential = Math.min(
        1,
        bot.genome.morphology.limbPotential + moved * 0.00018,
      );
    } else {
      bot.inactivitySec += dt;
    }

    // Structure auras & maintenance visits
    let pm25Mitigation = 1.0;
    let rainMitigation = 1.0;
    let energyAura = 0;

    for (const s of state.structures) {
      const recipe = getRecipeByKind(s.kind);
      const dist = Math.hypot(bot.x - s.x, bot.y - s.y);
      if (dist <= recipe.auraRadius + (s.tier - 1) * 28) {
        if (dist <= 64) {
          s.lastVisitedSec = state.simTimeSec;
          if (interactSignal > -0.1) {
            s.integrity = Math.min(s.maxIntegrity, s.integrity + 3.5 * dt);
          }
        }
        const tierBoost = 1 + (s.tier - 1) * 0.28;
        if (s.kind === 'moss_filter_tower') {
          pm25Mitigation = Math.min(pm25Mitigation, Math.max(0.18, 0.55 / tierBoost));
        } else if (s.kind === 'rain_dome') {
          rainMitigation = Math.min(rainMitigation, Math.max(0.2, 0.5 / tierBoost));
        } else if (s.kind === 'acoustic_shrine') {
          energyAura += 1.6 * tierBoost;
          bot.experience.soundExposed += dt * 0.04;
          bot.genome.morphology.acousticFinPotential = Math.min(
            1,
            bot.genome.morphology.acousticFinPotential + dt * 0.006,
          );
        } else if (s.kind === 'wind_arch') {
          energyAura += 0.9 * tierBoost;
        }
      }
    }

    // Environmental adaptation & metabolic drain
    const exposure = getZoneExposure(bot.zone);
    const pm25Drain = pm25Norm * 2.2 * exposure.pm25Factor * pm25Mitigation * (1 - bot.genome.morphology.mossCapPotential * 0.35);
    const rainDrain = rainNorm * 1.15 * exposure.rainFactor * rainMitigation;
    const baseDrain = 0.72 * exposure.energyDrainFactor;
    const ambientPhotosynth = weather.isDay && bot.zone !== 'basin' ? 0.42 : 0.14;
    const soundResonance = hasSoundShrine ? 0.22 : 0;

    bot.energy = Math.max(
      0,
      Math.min(
        bot.maxEnergy,
        bot.energy + (ambientPhotosynth + energyAura + soundResonance - baseDrain - pm25Drain - rainDrain) * dt,
      ),
    );

    // Adaptation morphology evolution from live weather exposure
    if (pm25Norm > 0.2) {
      bot.experience.pm25Adapted += pm25Norm * dt * 0.06;
      bot.genome.morphology.mossCapPotential = Math.min(
        1,
        bot.genome.morphology.mossCapPotential + pm25Norm * dt * 0.0055,
      );
      bot.genome.morphology.antennaePotential = Math.min(
        1,
        bot.genome.morphology.antennaePotential + pm25Norm * dt * 0.004,
      );
    }
    if (rainNorm > 0.2) {
      bot.experience.rainAdapted += rainNorm * dt * 0.05;
    }
    bot.genome.morphology.biolumPotential = Math.min(
      1,
      bot.genome.morphology.biolumPotential + activation.meanHiddenAbs * dt * 0.0014,
    );

    // Collect nearby nutrient droplets
    for (let j = state.nutrients.length - 1; j >= 0; j--) {
      const n = state.nutrients[j];
      if (Math.hypot(bot.x - n.x, bot.y - n.y) <= 28) {
        bot.energy = Math.min(bot.maxEnergy, bot.energy + n.energyValue);
        bot.explorationDist += 6;
        state.nutrients.splice(j, 1);
      }
    }

    let forceThoughtRefresh = false;

    // Collect nearby Knowledge Seed spores
    for (let j = state.spores.length - 1; j >= 0; j--) {
      const sp = state.spores[j];
      if (Math.hypot(bot.x - sp.x, bot.y - sp.y) <= 32) {
        bot.seedCountTotal += 1;
        bot.energy = Math.min(bot.maxEnergy, bot.energy + 18);
        bot.lastThoughtSeedId = sp.seedId;
        bot.recentAction = 'seed_pickup';
        forceThoughtRefresh = true;
        if (!bot.seedsCollected.includes(sp.seedId)) {
          bot.seedsCollected.push(sp.seedId);
        }
        if (!state.discoveredSeeds.includes(sp.seedId)) {
          state.discoveredSeeds.push(sp.seedId);
          const customLabel = state.customSeeds?.find((c) => c.id === sp.seedId)?.label;
          const starterLabel = STARTER_SEEDS.find((s) => s.id === sp.seedId)?.name;
          appendEventLog(state, {
            category: 'knowledge',
            textTh: `ค้นพบเมล็ดความรู้ใหม่: ${customLabel ?? starterLabel ?? sp.seedId}`,
          });
        }
        state.seedCollectionCounts[sp.seedId] =
          (state.seedCollectionCounts[sp.seedId] ?? 0) + 1;

        // Seed morphology affinity nudge
        if (sp.seedId === 'moss') bot.genome.morphology.mossCapPotential = Math.min(1, bot.genome.morphology.mossCapPotential + 0.14);
        if (sp.seedId === 'pm25' || sp.seedId === 'curiosity') bot.genome.morphology.antennaePotential = Math.min(1, bot.genome.morphology.antennaePotential + 0.14);
        if (sp.seedId === 'sound') bot.genome.morphology.acousticFinPotential = Math.min(1, bot.genome.morphology.acousticFinPotential + 0.16);
        if (sp.seedId === 'physics') bot.genome.morphology.pincerPotential = Math.min(1, bot.genome.morphology.pincerPotential + 0.16);
        if (sp.seedId === 'endurance') bot.genome.morphology.limbPotential = Math.min(1, bot.genome.morphology.limbPotential + 0.14);
        if (sp.seedId === 'signal') bot.genome.morphology.biolumPotential = Math.min(1, bot.genome.morphology.biolumPotential + 0.14);

        state.spores.splice(j, 1);

        // Synergy structure construction check
        const recipe = findSynergyRecipe(bot.seedsCollected);
        if (recipe && (interactSignal > -0.35 || bot.seedCountTotal >= 2)) {
          const prevMerges = state.totalMerges;
          const built = tryPlaceOrUpgradeStructure(state, recipe.id, bot.x, bot.lineageId);
          if (built) {
            bot.structureWork += 1;
            bot.experience.buildExperience += 0.25;
            bot.recentAction = state.totalMerges > prevMerges ? 'upgrading' : 'building';
            forceThoughtRefresh = true;
            bot.genome.morphology.pincerPotential = Math.min(
              1,
              bot.genome.morphology.pincerPotential + 0.12,
            );
            // Consume ingredients so bot can pursue new synergies too
            bot.seedsCollected = bot.seedsCollected.filter(
              (id) => id !== recipe.ingredients[0] && id !== recipe.ingredients[1],
            );
          }
        }
      }
    }

    // Update live Thai thought smoothly with cooldown (or immediately on key events)
    bot.thoughtCooldownSec = (bot.thoughtCooldownSec ?? 0) - dt;
    const majorWeatherSpike = rainNorm >= 0.45 || pm25Norm >= 0.42;
    if (
      forceThoughtRefresh ||
      !bot.thoughtText ||
      bot.thoughtCooldownSec <= 0 ||
      (majorWeatherSpike && bot.thoughtCooldownSec < THOUGHT_COOLDOWN_MIN_SEC * 0.5)
    ) {
      if (!forceThoughtRefresh) {
        if (isResting) {
          bot.recentAction = 'resting';
        } else if (majorWeatherSpike && shelter) {
          bot.recentAction = 'shelter';
        } else if (Math.hypot(driveX, driveY) > 0.6) {
          bot.recentAction = 'exploring';
        } else if (bot.energy < 34) {
          bot.recentAction = 'foraging';
        } else {
          bot.recentAction = 'idle';
        }
      }
      const thought = deriveBotThought(bot, {
        weather,
        nearestStructure: shelter,
        customSeeds: state.customSeeds,
        simTimeSec: state.simTimeSec,
        recentAction: bot.recentAction,
      });
      bot.thoughtText = thought.bubble;
      bot.thoughtDetail = thought.detail;
      bot.thoughtCooldownSec =
        THOUGHT_COOLDOWN_MIN_SEC +
        rng() * (THOUGHT_COOLDOWN_MAX_SEC - THOUGHT_COOLDOWN_MIN_SEC);
    }

    // Recompute fitness score
    bot.fitness = computeFitness({
      survivalSec: bot.survivalSec,
      explorationDist: bot.explorationDist,
      seedsCollected: bot.seedCountTotal,
      structureWork: bot.structureWork,
      inactivitySec: bot.inactivitySec,
    });

    if (bot.fitness > state.bestHistoricalFitness) {
      state.bestHistoricalFitness = bot.fitness;
      state.bestHistoricalGenome = cloneGenome(bot.genome);
    }

    // Reproduction when healthy & experienced
    if (
      bot.energy >= 86 &&
      bot.reproCooldownSec <= 0 &&
      bot.survivalSec >= 24 &&
      state.bots.length + newChildren.length < MAX_ACTIVE_BOTS + 1
    ) {
      bot.energy -= 36;
      bot.reproCooldownSec = 38 + rng() * 18;
      const adaptiveBias = {
        mossCapPotential: Math.min(0.6, bot.experience.pm25Adapted),
        acousticFinPotential: Math.min(0.6, bot.experience.soundExposed),
        pincerPotential: Math.min(0.6, bot.experience.buildExperience),
        limbPotential: Math.min(0.6, bot.experience.movementAccum * 0.2),
      };
      const childGenome = mutateGenome(bot.genome, adaptiveBias, 0.24, rng);
      const child = createBot(state, {
        x: bot.x + (rng() - 0.5) * 40,
        y: bot.y - 8,
        genome: childGenome,
        generation: bot.generation + 1,
        parentId: bot.id,
        energy: 72,
        rng,
      });
      newChildren.push(child);
      state.totalBirths += 1;
      if (child.generation > state.maxGeneration) {
        state.maxGeneration = child.generation;
        appendEventLog(state, {
          category: 'evolution',
          isMilestone: true,
          textTh: `ปลดล็อกวิวัฒนาการสูงสุดใหม่: รุ่น ${child.generation} (${child.lineageId})`,
        });
      } else {
        appendEventLog(state, {
          category: 'evolution',
          textTh: `บอทเกิดใหม่ ${child.lineageId}`,
        });
      }
    }

    // Mortality check (energy depleted or natural old age)
    if (bot.energy <= 0 || bot.ageSec >= bot.maxLifespanSec) {
      const reason = bot.energy <= 0 ? 'energy' : 'age';
      state.bots.splice(i, 1);
      recordLineageRetirement(state, bot, reason);
      if (state.nutrients.length < MAX_NUTRIENTS + 4) {
        state.nutrients.push(spawnNutrient(state, bot.x, bot.y, 26, rng));
      }
    }
  }

  if (newChildren.length > 0) {
    state.bots.push(...newChildren);
  }

  mergeAdjacentStructures(state);
  applyStructureWeatherDecay(state, dt, weather, rng);
  enforcePopulationBounds(state, rng);
}

/**
 * Optimized headless delta catch-up simulator.
 * Clamps elapsed time strictly to <= 24 hours and executes under 50ms.
 */
export function applyOfflineCatchup(
  state: TerrariumState,
  elapsedMs: number,
  weather: WeatherData,
  rng: RngFn = Math.random,
): OfflineCatchupResult {
  const startMs =
    typeof performance !== 'undefined' && performance.now
      ? performance.now()
      : Date.now();
  const clampedElapsedMs = Math.max(0, Math.min(MAX_OFFLINE_CATCHUP_MS, elapsedMs));
  const simulatedSec = clampedElapsedMs / 1000;

  if (simulatedSec <= 0) {
    return {
      clampedElapsedMs: 0,
      simulatedSec: 0,
      stepsRun: 0,
      durationMs: 0,
      birthsDelta: 0,
      archiveDelta: 0,
    };
  }

  const beforeBirths = state.totalBirths;
  const beforeArchive = state.lineageArchive.length;
  const beforeMaxGen = state.maxGeneration;
  const beforeStructures = state.structures.length;
  const beforeMerges = state.totalMerges;
  const beforeSeeds = state.discoveredSeeds.length;
  const existingIds = new Set((state.eventLog ?? []).map((e) => e.id));

  // Cap simulation steps to keep headless 24h catch-up fast (< 50ms on mobile & desktop).
  const targetSteps = Math.min(100, Math.max(1, Math.ceil(simulatedSec / 6)));
  const perStepEffectiveSec = simulatedSec / targetSteps;

  for (let s = 0; s < targetSteps; s++) {
    // Advance physics with bounded dt for numerical stability, plus scaled weather/clock progression
    const stepDt = Math.min(0.25, perStepEffectiveSec);
    stepSimulation(state, stepDt, weather, rng);

    const extraSec = Math.max(0, perStepEffectiveSec - stepDt);
    if (extraSec > 0) {
      state.simTimeSec += extraSec;
      for (const bot of state.bots) {
        bot.survivalSec += extraSec * 0.08;
        bot.ageSec += extraSec * 0.03;
      }
      applyStructureWeatherDecay(state, Math.min(1.5, extraSec * 0.02), weather, rng);
      enforcePopulationBounds(state, rng);
    }
  }

  const endMs =
    typeof performance !== 'undefined' && performance.now
      ? performance.now()
      : Date.now();

  const offlineEvents = (state.eventLog ?? []).filter((e) => !existingIds.has(e.id));
  for (const e of offlineEvents) {
    e.isOffline = true;
  }

  const awayDigest =
    clampedElapsedMs >= AWAY_DIGEST_MIN_MS
      ? buildAwayDigest({
          elapsedMs: clampedElapsedMs,
          generationDelta: state.maxGeneration - beforeMaxGen,
          structuresBuiltDelta: Math.max(0, state.structures.length - beforeStructures),
          structuresUpgradedDelta: Math.max(0, state.totalMerges - beforeMerges),
          newSeedsCount: Math.max(0, state.discoveredSeeds.length - beforeSeeds),
          birthsDelta: state.totalBirths - beforeBirths,
          archiveDelta: state.lineageArchive.length - beforeArchive,
          events: offlineEvents,
        })
      : null;

  return {
    clampedElapsedMs,
    simulatedSec,
    stepsRun: targetSteps,
    durationMs: Math.max(0, endMs - startMs),
    birthsDelta: state.totalBirths - beforeBirths,
    archiveDelta: state.lineageArchive.length - beforeArchive,
    awayDigest,
  };
}

export const MAX_BURST_SPORES = 22;

export interface SeedImportOutcome {
  added: CustomKnowledgeSeed[];
  updated: CustomKnowledgeSeed[];
  unchangedCount: number;
  spawnedCount: number;
  totalCustomSeeds: number;
}

/**
 * Merges validated imported seeds into state.customSeeds and drops glowing spores
 * from the top Sky Canopy so bots can immediately discover them.
 */
export function mergeAndDropCustomSeeds(
  state: TerrariumState,
  incoming: CustomKnowledgeSeed[],
  rng: RngFn = Math.random,
): SeedImportOutcome {
  const existing = state.customSeeds ?? [];
  const mergedResult = mergeCustomSeeds(existing, incoming);
  state.customSeeds = mergedResult.merged;

  const toSpawn = [...mergedResult.added, ...mergedResult.updated].slice(0, 12);
  let spawnedCount = 0;

  for (const seed of toSpawn) {
    if (state.spores.length >= MAX_BURST_SPORES) {
      state.spores.shift();
    }
    state.spores.push(spawnSpore(state, rng, seed.id, true));
    spawnedCount += 1;
  }

  return {
    added: mergedResult.added,
    updated: mergedResult.updated,
    unchangedCount: mergedResult.unchangedCount,
    spawnedCount,
    totalCustomSeeds: state.customSeeds.length,
  };
}

export function getBestBot(state: TerrariumState): Bot | null {
  if (state.bots.length === 0) return null;
  let best = state.bots[0];
  for (let i = 1; i < state.bots.length; i++) {
    if (state.bots[i].fitness > best.fitness) {
      best = state.bots[i];
    }
  }
  return best;
}

export interface CheckpointInjectionOutcome {
  bot: Bot;
  archivedBotId: string | null;
}

/**
 * Injects a validated Colab brain checkpoint as a "Colab Upgraded" prototype.
 * Strictly preserves MAX_ACTIVE_BOTS <= 16 by archiving the oldest/lowest-fitness
 * existing bot to Lineage Archive if the dome is already full.
 */
export function injectBrainCheckpointBot(
  state: TerrariumState,
  checkpoint: BrainCheckpointV1,
  rng: RngFn = Math.random,
): CheckpointInjectionOutcome {
  let archivedBotId: string | null = null;

  while (state.bots.length >= MAX_ACTIVE_BOTS) {
    let worstIdx = 0;
    let worstScore = Number.POSITIVE_INFINITY;
    for (let i = 0; i < state.bots.length; i++) {
      const b = state.bots[i];
      const retentionScore = b.fitness - b.ageSec * 0.15;
      if (retentionScore < worstScore) {
        worstScore = retentionScore;
        worstIdx = i;
      }
    }
    const [retired] = state.bots.splice(worstIdx, 1);
    recordLineageRetirement(state, retired, 'population_cap');
    archivedBotId = retired.id;
  }

  const baseTag = checkpoint.lineageTag.startsWith('Colab-')
    ? checkpoint.lineageTag
    : `Colab-${checkpoint.lineageTag}`;
  const lineageTag = baseTag.slice(0, 24);
  const nextGen = Math.max(checkpoint.generation, state.maxGeneration) + 1;

  const injected = createBot(state, {
    x: DOME_CX + (rng() - 0.5) * 140 * WORLD_SCALE,
    y: Math.round(440 * WORLD_SCALE),
    genome: cloneGenome(checkpoint.genome),
    lineageTag,
    generation: nextGen,
    parentId: null,
    energy: 92,
    rng,
  });

  state.bots.push(injected);
  state.totalBirths += 1;
  if (injected.generation > state.maxGeneration) {
    state.maxGeneration = injected.generation;
  }

  enforcePopulationBounds(state, rng);

  return { bot: injected, archivedBotId };
}

/**
 * Backward-compatible migration for TASK-001/002/003 saves created at 1200x1000 scale.
 * Rescales bot, spore, nutrient, and structure coordinates cleanly into the 1.5x dome
 * without losing generation, lineage, customSeeds, or discovered recipes.
 */
export function migrateStateToExpandedWorld(state: TerrariumState): TerrariumState {
  state.globalBuffLevel = state.globalBuffLevel ?? 0;
  state.filterBonus = state.filterBonus ?? 0;
  state.waterRetentionBonus = state.waterRetentionBonus ?? 0;
  if (!Array.isArray(state.eventLog)) {
    state.eventLog = [];
  }
  ensureBaselineSnapshot(state);

  const isLegacyScale =
    state.worldScale === undefined || state.worldScale < WORLD_SCALE - 0.05;

  if (isLegacyScale) {
    for (const bot of state.bots) {
      const m = migrateLegacyCoord(bot.x, bot.y);
      const c = clampToDome(m.x, m.y, Math.round(44 * WORLD_SCALE));
      bot.x = c.x;
      bot.y = c.y;
      bot.zone = getZoneAt(bot.x, bot.y);
    }

    for (const sp of state.spores) {
      const m = migrateLegacyCoord(sp.x, sp.y);
      const c = clampToDome(m.x, m.y, 56);
      sp.x = c.x;
      sp.y = c.y;
    }

    for (const n of state.nutrients) {
      const m = migrateLegacyCoord(n.x, n.y);
      const c = clampToDome(m.x, m.y, 48);
      n.x = c.x;
      n.y = c.y;
    }

    for (const st of state.structures) {
      const m = migrateLegacyCoord(st.x, st.y);
      const zone = st.zone ?? getStructureZoneAt(m.x, m.y);
      st.zone = zone;
      st.x = clampStructureXToZone(zone, m.x);
      st.y = getStructureAnchorY(zone, st.x, state.waterLevel);
    }

    state.worldScale = WORLD_SCALE;
  } else {
    // Still ensure every entity stays cleanly inside the expanded dome & zone anchors
    for (const bot of state.bots) {
      const c = clampToDome(bot.x, bot.y, Math.round(44 * WORLD_SCALE));
      bot.x = c.x;
      bot.y = c.y;
      bot.zone = getZoneAt(bot.x, bot.y);
    }
    for (const st of state.structures) {
      const zone = st.zone ?? getStructureZoneAt(st.x, st.y);
      st.zone = zone;
      st.x = clampStructureXToZone(zone, st.x);
      st.y = getStructureAnchorY(zone, st.x, state.waterLevel);
    }
  }

  return state;
}

