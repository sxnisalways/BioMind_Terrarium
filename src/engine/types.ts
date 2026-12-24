export type EcoZoneId = 'sky' | 'ledge' | 'plateau' | 'basin';

export type StructureZoneId =
  | 'left_ledge'
  | 'plateau'
  | 'right_ledge'
  | 'basin_underground';

export const MIN_BOTS = 3;
export const MAX_BOTS = 24;
export const MAX_STRUCTURES = 24;
export const MAX_ARCHIVE = 50;

export type StarterSeedId =
  | 'pm25'
  | 'moss'
  | 'rain'
  | 'physics'
  | 'sound'
  | 'endurance'
  | 'memory'
  | 'risk_guard'
  | 'curiosity'
  | 'signal';

export type SeedId = StarterSeedId | (string & {});

export type SeedPackSource = 'takeout_2026' | 'sheets_sync' | 'manual';

export interface CustomKnowledgeSeed {
  id: string;
  label: string;
  category: string;
  weight: number;
  color?: string;
  traits?: string[];
  source: SeedPackSource;
  glow: 'amber' | 'cyan' | 'moss' | 'rose' | 'spore';
  importedAt: string;
}

export type StructureKind =
  | 'moss_filter_tower'
  | 'rain_dome'
  | 'acoustic_shrine'
  | 'wind_arch';

export type WeatherOverrideMode =
  | 'auto'
  | 'clear_sun'
  | 'heavy_rain'
  | 'high_pm25'
  | 'deep_night';

export type SimSpeed = 0 | 1 | 4 | 10;

export interface KnowledgeSeed {
  id: SeedId;
  name: string;
  category: 'environment' | 'structure' | 'cognition' | 'adaptation';
  color: string;
  glow: 'amber' | 'cyan' | 'moss' | 'rose' | 'spore';
  description: string;
  morphologyAffinity: string;
}

export interface SynergyRecipe {
  id: StructureKind;
  name: string;
  shortName: string;
  ingredients: [SeedId, SeedId];
  auraDescription: string;
  auraRadius: number;
  color: string;
  glow: 'amber' | 'cyan' | 'moss' | 'rose';
}

export interface NeuralWeights {
  /** Input -> Hidden weights: length = 10 * 10 = 100 */
  wIH: number[];
  /** Hidden biases: length = 10 */
  bH: number[];
  /** Hidden -> Output weights: length = 10 * 4 = 40 */
  wHO: number[];
  /** Output biases: length = 4 */
  bO: number[];
}

export interface NeuralActivationSnapshot {
  inputs: number[];
  hidden: number[];
  outputs: number[];
  meanHiddenAbs: number;
}

/** All values normalized to [0.0, 1.0]. */
export interface MorphologyGenes {
  bodyScale: number;
  hueShift: number;
  limbPotential: number;
  antennaePotential: number;
  mossCapPotential: number;
  acousticFinPotential: number;
  pincerPotential: number;
  biolumPotential: number;
}

export interface MorphologyProfile {
  scale: number;
  hue: number;
  limbCount: 0 | 1 | 2 | 3 | 4;
  antennaeCount: 0 | 1 | 2;
  mossCap: number;
  acousticFins: number;
  pincers: number;
  coreLuminosity: number;
  corePulseHz: number;
  activeSkills: string[];
}

export interface BotExperience {
  movementAccum: number;
  pm25Adapted: number;
  soundExposed: number;
  rainAdapted: number;
  buildExperience: number;
  curiosityScore: number;
}

export interface Genome {
  weights: NeuralWeights;
  morphology: MorphologyGenes;
  lineageTag: string;
}

export interface Bot {
  id: string;
  lineageId: string;
  parentId: string | null;
  generation: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  energy: number;
  maxEnergy: number;
  ageSec: number;
  maxLifespanSec: number;
  survivalSec: number;
  explorationDist: number;
  inactivitySec: number;
  seedsCollected: SeedId[];
  seedCountTotal: number;
  structureWork: number;
  fitness: number;
  reproCooldownSec: number;
  zone: EcoZoneId;
  facing: -1 | 1;
  walkPhase: number;
  genome: Genome;
  experience: BotExperience;
  lastActivation: NeuralActivationSnapshot;
  birthTimeSec: number;
  retiredReason?: string;
  recentAction?: BotRecentAction;
  thoughtText?: string;
  thoughtDetail?: string;
  thoughtCooldownSec?: number;
  lastThoughtSeedId?: SeedId;
}

export type BotRecentAction =
  | 'idle'
  | 'foraging'
  | 'seed_pickup'
  | 'building'
  | 'upgrading'
  | 'resting'
  | 'exploring'
  | 'shelter';

export interface FloatingSpore {
  id: string;
  seedId: SeedId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  swayOffset: number;
  ageSec: number;
}

export interface NutrientDroplet {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  energyValue: number;
  ageSec: number;
}

export interface Structure {
  id: string;
  kind: StructureKind;
  x: number;
  y: number;
  tier: 1 | 2 | 3 | 4;
  zone?: StructureZoneId;
  integrity: number;
  maxIntegrity: number;
  lastVisitedSec: number;
  createdAtSec: number;
  builderLineageId: string;
  pulsePhase: number;
}

export interface LineageRecord {
  id: string;
  lineageId: string;
  generation: number;
  parentId: string | null;
  fitness: number;
  survivalSec: number;
  seedCountTotal: number;
  structureWork: number;
  seedsCollected: SeedId[];
  retiredAtSec: number;
  reason: 'age' | 'energy' | 'population_cap' | 'archived';
  dominantTraits: string[];
  genome: Genome;
}

export interface WeatherData {
  temperatureC: number;
  precipitationMm: number;
  windSpeedKmh: number;
  cloudCoverPct: number;
  isDay: boolean;
  pm25: number;
  solarPhase: number;
  source: 'open-meteo' | 'cache' | 'fallback' | 'override';
  locationLabel: string;
  latitude: number;
  longitude: number;
  fetchedAtMs: number;
  mode: WeatherOverrideMode;
}

export type EventCategory = 'evolution' | 'structure' | 'weather' | 'knowledge';

export interface TerrariumEventEntry {
  id: string;
  timestampIso: string;
  hhmm: string;
  category: EventCategory;
  textTh: string;
  isOffline?: boolean;
  isMilestone?: boolean;
}

export interface BaselineSnapshot {
  createdAtIso: string;
  generation: number;
  activeBots: number;
  structuresCount: number;
  discoveredSeedsCount: number;
  bestFitness: number;
  waterLevel: number;
  globalBuffLevel: number;
}

export interface AwayDigestSummary {
  elapsedMs: number;
  durationTh: string;
  generationDelta: number;
  structuresBuiltDelta: number;
  structuresUpgradedDelta: number;
  newSeedsCount: number;
  birthsDelta: number;
  archiveDelta: number;
  hasMilestone: boolean;
  highlights: TerrariumEventEntry[];
}

export interface TerrariumState {
  simTimeSec: number;
  tickCount: number;
  waterLevel: number;
  bots: Bot[];
  spores: FloatingSpore[];
  nutrients: NutrientDroplet[];
  structures: Structure[];
  lineageArchive: LineageRecord[];
  discoveredSeeds: SeedId[];
  seedCollectionCounts: Record<SeedId, number>;
  bestHistoricalGenome: Genome | null;
  bestHistoricalFitness: number;
  maxGeneration: number;
  totalBirths: number;
  totalMerges: number;
  totalDecays: number;
  nextEntityId: number;
  sporeSpawnTimer: number;
  nutrientSpawnTimer: number;
  soundPulseTimer: number;
  customSeeds?: CustomKnowledgeSeed[];
  globalBuffLevel?: number;
  filterBonus?: number;
  waterRetentionBonus?: number;
  worldScale?: number;
  eventLog?: TerrariumEventEntry[];
  baselineSnapshot?: BaselineSnapshot;
  lastWeatherTag?: string;
}

export interface OfflineCatchupResult {
  clampedElapsedMs: number;
  simulatedSec: number;
  stepsRun: number;
  durationMs: number;
  birthsDelta: number;
  archiveDelta: number;
  awayDigest?: AwayDigestSummary | null;
}

export interface PersistedTerrariumPayload {
  schemaVersion: 1;
  savedAt: number;
  weatherOverride: WeatherOverrideMode;
  state: TerrariumState;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  targetX: number;
  targetY: number;
  targetZoom: number;
}
