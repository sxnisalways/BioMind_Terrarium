import type { CustomKnowledgeSeed, KnowledgeSeed, SeedPackSource } from '../engine/types';

export const SEED_PACK_SCHEMA = 'biomind_seed_pack_v1' as const;
export const SEED_PACK_VERSION = '1.0' as const;
export const MAX_SEED_PACK_BYTES = 500 * 1024; // 500 KB strict safety cap
export const MAX_SEEDS_PER_IMPORT = 50;

export const VALID_SEED_SOURCES: readonly SeedPackSource[] = [
  'takeout_2026',
  'sheets_sync',
  'manual',
] as const;

export const FORBIDDEN_RAW_CHAT_FIELDS: readonly string[] = [
  'titleUrl',
  'safeHtmlItem',
  'subtitles',
  'messages',
  'transcript',
  'chatHistory',
  'chat_history',
  'conversation',
] as const;

const FORBIDDEN_KEYS_LOWER = new Set(FORBIDDEN_RAW_CHAT_FIELDS.map((k) => k.toLowerCase()));
const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

export interface SeedPackItemInput {
  id: string;
  label: string;
  category: string;
  weight: number;
  color?: string;
  traits?: string[];
}

export interface BioMindSeedPackV1 {
  schema?: typeof SEED_PACK_SCHEMA;
  schemaVersion: typeof SEED_PACK_VERSION;
  source: SeedPackSource;
  generatedAt: string;
  seeds: SeedPackItemInput[];
}

export type SeedPackValidationResult =
  | { ok: true; pack: BioMindSeedPackV1; normalizedSeeds: CustomKnowledgeSeed[] }
  | { ok: false; error: string };

export interface SeedMergeResult {
  merged: CustomKnowledgeSeed[];
  added: CustomKnowledgeSeed[];
  updated: CustomKnowledgeSeed[];
  unchangedCount: number;
}

export function getUtf8ByteLength(input: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(input).byteLength;
  }
  return input.length * 2;
}

export function normalizeSeedId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

/**
 * Recursively detects raw chat / Takeout keys anywhere in the JSON tree.
 */
export function findForbiddenRawChatField(value: unknown, depth = 0): string | null {
  if (depth > 16 || value === null || typeof value !== 'object') {
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = findForbiddenRawChatField(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS_LOWER.has(key.toLowerCase())) {
      return key;
    }
    const hit = findForbiddenRawChatField(nested, depth + 1);
    if (hit) return hit;
  }
  return null;
}

export function deriveSeedGlow(category: string): KnowledgeSeed['glow'] {
  const c = category.trim().toLowerCase();
  if (c.includes('env') || c.includes('eco') || c.includes('bio') || c.includes('nature') || c.includes('moss')) {
    return 'moss';
  }
  if (c.includes('struct') || c.includes('arch') || c.includes('phys') || c.includes('build')) {
    return 'cyan';
  }
  if (c.includes('adapt') || c.includes('guard') || c.includes('risk') || c.includes('health')) {
    return 'rose';
  }
  if (c.includes('cog') || c.includes('mind') || c.includes('mem') || c.includes('ai') || c.includes('code')) {
    return 'spore';
  }
  return 'amber';
}

export function deriveSeedDefaultColor(glow: KnowledgeSeed['glow']): string {
  switch (glow) {
    case 'moss':
      return '#84c97d';
    case 'cyan':
      return '#72d5e8';
    case 'rose':
      return '#e298a4';
    case 'spore':
      return '#b9a6eb';
    case 'amber':
    default:
      return '#f4ca76';
  }
}

export function validateSeedPack(
  raw: unknown,
  byteLength?: number,
): SeedPackValidationResult {
  if (byteLength !== undefined && byteLength > MAX_SEED_PACK_BYTES) {
    return {
      ok: false,
      error: `Seed pack is too large (${Math.round(byteLength / 1024)} KB). Max allowed size is 500 KB to prevent uploading raw Takeout exports.`,
    };
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid seed pack: expected a JSON object.' };
  }

  const forbiddenKey = findForbiddenRawChatField(raw);
  if (forbiddenKey) {
    return {
      ok: false,
      error: `Rejected for privacy safety: payload contains forbidden raw chat field "${forbiddenKey}".`,
    };
  }

  const obj = raw as Record<string, unknown>;

  if (obj.schema !== undefined && obj.schema !== SEED_PACK_SCHEMA) {
    return {
      ok: false,
      error: `Invalid schema identifier. Expected "${SEED_PACK_SCHEMA}".`,
    };
  }

  if (obj.schemaVersion !== SEED_PACK_VERSION) {
    return {
      ok: false,
      error: `Unsupported schemaVersion "${String(obj.schemaVersion ?? '')}". Expected "${SEED_PACK_VERSION}".`,
    };
  }

  if (
    typeof obj.source !== 'string' ||
    !VALID_SEED_SOURCES.includes(obj.source as SeedPackSource)
  ) {
    return {
      ok: false,
      error: `Invalid source "${String(obj.source ?? '')}". Expected one of: ${VALID_SEED_SOURCES.join(', ')}.`,
    };
  }

  if (
    typeof obj.generatedAt !== 'string' ||
    !ISO_TIMESTAMP_RE.test(obj.generatedAt.trim()) ||
    Number.isNaN(Date.parse(obj.generatedAt))
  ) {
    return {
      ok: false,
      error: 'Invalid generatedAt: expected a valid ISO-8601 timestamp string.',
    };
  }

  if (!Array.isArray(obj.seeds)) {
    return { ok: false, error: 'Invalid seeds field: expected an array.' };
  }

  if (obj.seeds.length === 0) {
    return { ok: false, error: 'Seed pack contains zero seeds.' };
  }

  if (obj.seeds.length > MAX_SEEDS_PER_IMPORT) {
    return {
      ok: false,
      error: `Too many seeds (${obj.seeds.length}). Maximum allowed per import is ${MAX_SEEDS_PER_IMPORT}.`,
    };
  }

  const validatedItems: SeedPackItemInput[] = [];
  const normalizedSeeds: CustomKnowledgeSeed[] = [];
  const importedAt = new Date().toISOString();
  const source = obj.source as SeedPackSource;

  for (let i = 0; i < obj.seeds.length; i++) {
    const entry = obj.seeds[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { ok: false, error: `Seed at index ${i} must be an object.` };
    }
    const item = entry as Record<string, unknown>;

    if (typeof item.id !== 'string' || !item.id.trim()) {
      return { ok: false, error: `Seed at index ${i} is missing a valid string "id".` };
    }
    const normId = normalizeSeedId(item.id);
    if (!normId) {
      return { ok: false, error: `Seed id "${item.id}" cannot be normalized to an alphanumeric identifier.` };
    }

    if (typeof item.label !== 'string' || !item.label.trim()) {
      return { ok: false, error: `Seed "${normId}" is missing a non-empty "label".` };
    }
    const label = item.label.trim().slice(0, 60);

    if (typeof item.category !== 'string' || !item.category.trim()) {
      return { ok: false, error: `Seed "${normId}" is missing a non-empty "category".` };
    }
    const category = item.category.trim().slice(0, 32);

    if (
      typeof item.weight !== 'number' ||
      !Number.isFinite(item.weight) ||
      item.weight < 0.1 ||
      item.weight > 1.0
    ) {
      return {
        ok: false,
        error: `Seed "${normId}" has invalid weight "${String(item.weight)}". Must be a finite number between 0.1 and 1.0.`,
      };
    }
    const weight = Number(item.weight.toFixed(4));

    let color: string | undefined;
    if (item.color !== undefined && item.color !== null && item.color !== '') {
      if (typeof item.color !== 'string' || !HEX_COLOR_RE.test(item.color.trim())) {
        return {
          ok: false,
          error: `Seed "${normId}" has invalid hex color "${String(item.color)}".`,
        };
      }
      color = item.color.trim().toLowerCase();
    }

    let traits: string[] | undefined;
    if (item.traits !== undefined) {
      if (!Array.isArray(item.traits) || item.traits.length > 12) {
        return {
          ok: false,
          error: `Seed "${normId}" has invalid traits: expected an array of up to 12 strings.`,
        };
      }
      traits = [];
      for (const t of item.traits) {
        if (typeof t !== 'string' || !t.trim()) {
          return {
            ok: false,
            error: `Seed "${normId}" contains an invalid trait value (expected non-empty string).`,
          };
        }
        traits.push(t.trim().slice(0, 32));
      }
    }

    const glow = deriveSeedGlow(category);
    const resolvedColor = color ?? deriveSeedDefaultColor(glow);

    validatedItems.push({
      id: normId,
      label,
      category,
      weight,
      color: resolvedColor,
      traits,
    });
    normalizedSeeds.push({
      id: normId,
      label,
      category,
      weight,
      color: resolvedColor,
      traits,
      source,
      glow,
      importedAt,
    });
  }

  return {
    ok: true,
    pack: {
      schema: SEED_PACK_SCHEMA,
      schemaVersion: SEED_PACK_VERSION,
      source,
      generatedAt: obj.generatedAt.trim(),
      seeds: validatedItems,
    },
    normalizedSeeds,
  };
}

export function parseSeedPackJson(
  rawJson: string,
  fileSizeBytes?: number,
): SeedPackValidationResult {
  const effectiveBytes = Math.max(fileSizeBytes ?? 0, getUtf8ByteLength(rawJson));
  if (effectiveBytes > MAX_SEED_PACK_BYTES) {
    return {
      ok: false,
      error: `Seed pack is too large (${Math.round(effectiveBytes / 1024)} KB). Max allowed size is 500 KB to prevent uploading raw Takeout exports.`,
    };
  }
  if (!rawJson.trim()) {
    return { ok: false, error: 'Seed pack JSON is empty.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Malformed JSON: please check syntax and try again.' };
  }
  return validateSeedPack(parsed, effectiveBytes);
}

/**
 * Merges incoming validated seeds into existing custom seed pool.
 * Deduplicates by normalized id; keeps/updates record when incoming weight is strictly higher.
 */
export function mergeCustomSeeds(
  existing: CustomKnowledgeSeed[],
  incoming: CustomKnowledgeSeed[],
): SeedMergeResult {
  const byId = new Map<string, CustomKnowledgeSeed>();
  for (const s of existing) {
    const key = normalizeSeedId(s.id);
    if (key) byId.set(key, { ...s, id: key });
  }

  const added: CustomKnowledgeSeed[] = [];
  const updated: CustomKnowledgeSeed[] = [];
  let unchangedCount = 0;

  for (const raw of incoming) {
    const key = normalizeSeedId(raw.id);
    if (!key) continue;
    const candidate: CustomKnowledgeSeed = { ...raw, id: key };
    const current = byId.get(key);
    if (!current) {
      byId.set(key, candidate);
      added.push(candidate);
    } else if (candidate.weight > current.weight) {
      const mergedItem: CustomKnowledgeSeed = {
        ...current,
        ...candidate,
        color: candidate.color ?? current.color,
        traits: candidate.traits ?? current.traits,
      };
      byId.set(key, mergedItem);
      updated.push(mergedItem);
    } else {
      unchangedCount += 1;
    }
  }

  return {
    merged: Array.from(byId.values()),
    added,
    updated,
    unchangedCount,
  };
}

export function isValidCustomSeedRecord(raw: unknown): raw is CustomKnowledgeSeed {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Record<string, unknown>;
  return (
    typeof s.id === 'string' &&
    normalizeSeedId(s.id).length > 0 &&
    typeof s.label === 'string' &&
    s.label.trim().length > 0 &&
    typeof s.category === 'string' &&
    typeof s.weight === 'number' &&
    Number.isFinite(s.weight) &&
    s.weight >= 0.1 &&
    s.weight <= 1.0
  );
}
