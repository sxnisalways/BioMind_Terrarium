import type { KnowledgeSeed, SeedId, SynergyRecipe } from '../engine/types';

export const STARTER_SEEDS: KnowledgeSeed[] = [
  {
    id: 'pm25',
    name: 'PM2.5',
    category: 'environment',
    color: '#d89b6a',
    glow: 'amber',
    description: 'Airborne particulate sensing that drives filtration caps and sensory antennae.',
    morphologyAffinity: 'Sensory Antennae & Filtration Cap',
  },
  {
    id: 'moss',
    name: 'Moss',
    category: 'environment',
    color: '#7ab66e',
    glow: 'moss',
    description: 'Living bryophyte symbiote that purifies toxic haze and cushions structures.',
    morphologyAffinity: 'Moss Filtration Cap',
  },
  {
    id: 'rain',
    name: 'Rain',
    category: 'environment',
    color: '#6ec4de',
    glow: 'cyan',
    description: 'Precipitation pattern recognition linking sky canopy cycles to the root basin.',
    morphologyAffinity: 'Hydro-gloss Silhouette',
  },
  {
    id: 'physics',
    name: 'Physics',
    category: 'structure',
    color: '#9db4df',
    glow: 'spore',
    description: 'Load balance and arch mechanics unlocking elevated perches and rain domes.',
    morphologyAffinity: 'Manipulator Pincers',
  },
  {
    id: 'sound',
    name: 'Sound',
    category: 'environment',
    color: '#88e0d8',
    glow: 'cyan',
    description: 'Harmonic resonance that calms metabolic drift and stimulates lateral fins.',
    morphologyAffinity: 'Acoustic Ripple Fins',
  },
  {
    id: 'endurance',
    name: 'Endurance',
    category: 'adaptation',
    color: '#e6b86a',
    glow: 'amber',
    description: 'Sustained stamina across windy upper ledges and nocturnal chill.',
    morphologyAffinity: 'Locomotive Limbs',
  },
  {
    id: 'memory',
    name: 'Memory',
    category: 'cognition',
    color: '#b6a0e6',
    glow: 'spore',
    description: 'Spatial recall guiding organisms back to shelter and unmaintained landmarks.',
    morphologyAffinity: 'Bioluminescent Core Stability',
  },
  {
    id: 'risk_guard',
    name: 'Risk Guard',
    category: 'adaptation',
    color: '#df8c8c',
    glow: 'rose',
    description: 'Protective instinct that balances ledge exposure against subterranean refuge.',
    morphologyAffinity: 'Compact Protective Shell',
  },
  {
    id: 'curiosity',
    name: 'Curiosity',
    category: 'cognition',
    color: '#f6d178',
    glow: 'amber',
    description: 'Exploratory drive pulling prototypes toward drifting spores and upper winds.',
    morphologyAffinity: 'Curved Sensory Whiskers',
  },
  {
    id: 'signal',
    name: 'Signal',
    category: 'cognition',
    color: '#7bf0dc',
    glow: 'cyan',
    description: 'Bioluminescent pulse coordination amplifying cooperative structure building.',
    morphologyAffinity: 'Core Pulse Luminosity',
  },
];

export const SYNERGY_RECIPES: SynergyRecipe[] = [
  {
    id: 'moss_filter_tower',
    name: 'Moss Air-Filter Tower',
    shortName: 'Filter Tower',
    ingredients: ['pm25', 'moss'],
    auraDescription: 'Purifies PM2.5 drain radius around the plateau.',
    auraRadius: 145,
    color: '#7fb874',
    glow: 'moss',
  },
  {
    id: 'rain_dome',
    name: 'Rain Dome / Water Collector',
    shortName: 'Rain Dome',
    ingredients: ['rain', 'physics'],
    auraDescription: 'Provides rain shelter and gently irrigates the Root Basin.',
    auraRadius: 130,
    color: '#78cbe0',
    glow: 'cyan',
  },
  {
    id: 'acoustic_shrine',
    name: 'Acoustic Sound Shrine',
    shortName: 'Sound Shrine',
    ingredients: ['sound', 'moss'],
    auraDescription: 'Emits calming harmonic pulses restoring creature energy.',
    auraRadius: 150,
    color: '#e6c576',
    glow: 'amber',
  },
  {
    id: 'wind_arch',
    name: 'Elevated Perch / Wind Arch',
    shortName: 'Wind Arch',
    ingredients: ['physics', 'endurance'],
    auraDescription: 'High-altitude vantage & rest locus reducing wind fatigue.',
    auraRadius: 135,
    color: '#b6a8dc',
    glow: 'rose',
  },
];

const SEED_MAP = new Map<SeedId, KnowledgeSeed>(
  STARTER_SEEDS.map((seed) => [seed.id, seed]),
);

const RECIPE_MAP = new Map(
  SYNERGY_RECIPES.map((recipe) => [recipe.id, recipe]),
);

export function getSeedById(
  id: SeedId,
  customSeeds?: Array<{
    id: string;
    label: string;
    category: string;
    color?: string;
    glow: KnowledgeSeed['glow'];
    traits?: string[];
  }>,
): KnowledgeSeed {
  const seed = SEED_MAP.get(id);
  if (seed) return seed;

  const custom = customSeeds?.find((c) => c.id === id);
  if (custom) {
    const mappedCategory: KnowledgeSeed['category'] =
      custom.category === 'environment' ||
      custom.category === 'structure' ||
      custom.category === 'cognition' ||
      custom.category === 'adaptation'
        ? custom.category
        : 'cognition';
    return {
      id: custom.id,
      name: custom.label,
      category: mappedCategory,
      color: custom.color ?? '#f4ca76',
      glow: custom.glow,
      description: `Imported knowledge seed (${custom.category}).`,
      morphologyAffinity:
        custom.traits && custom.traits.length > 0
          ? custom.traits.join(', ')
          : 'Adaptive Bioluminescence',
    };
  }

  return {
    id,
    name: id.replace(/_/g, ' '),
    category: 'cognition',
    color: '#d8c9f2',
    glow: 'spore',
    description: 'Imported knowledge spore drifting through the dome.',
    morphologyAffinity: 'Adaptive Trait',
  };
}

export function getRecipeByKind(id: SynergyRecipe['id']): SynergyRecipe {
  const recipe = RECIPE_MAP.get(id);
  if (!recipe) {
    throw new Error(`Unknown synergy recipe: ${id}`);
  }
  return recipe;
}

export function findSynergyRecipe(seedIds: SeedId[]): SynergyRecipe | null {
  const owned = new Set(seedIds);
  for (const recipe of SYNERGY_RECIPES) {
    if (owned.has(recipe.ingredients[0]) && owned.has(recipe.ingredients[1])) {
      return recipe;
    }
  }
  return null;
}

export function createEmptySeedCounts(): Record<SeedId, number> {
  return {
    pm25: 0,
    moss: 0,
    rain: 0,
    physics: 0,
    sound: 0,
    endurance: 0,
    memory: 0,
    risk_guard: 0,
    curiosity: 0,
    signal: 0,
  };
}
