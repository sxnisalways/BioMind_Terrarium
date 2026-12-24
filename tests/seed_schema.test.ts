import { describe, expect, it } from 'vitest';
import {
  MAX_SEEDS_PER_IMPORT,
  MAX_SEED_PACK_BYTES,
  SEED_PACK_SCHEMA,
  mergeCustomSeeds,
  normalizeSeedId,
  parseSeedPackJson,
  validateSeedPack,
} from '../src/data/seedSchema';
import { createInitialState, mergeAndDropCustomSeeds } from '../src/engine/simulation';
import { STORAGE_KEY, loadTerrarium, saveTerrarium } from '../src/engine/storage';
import type { StorageLike } from '../src/engine/weather';

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function makeValidPack(overrides?: Record<string, unknown>) {
  return {
    schema: SEED_PACK_SCHEMA,
    schemaVersion: '1.0',
    source: 'takeout_2026',
    generatedAt: '2026-12-24T08:00:00Z',
    seeds: [
      {
        id: 'Solar Mesh!',
        label: 'Solar Mesh',
        category: 'environment',
        weight: 0.72,
        color: '#88d59a',
        traits: ['photo_adapt', 'glow'],
      },
      {
        id: 'quantum-echo',
        label: 'Quantum Echo',
        category: 'cognition',
        weight: 0.5,
      },
    ],
    ...overrides,
  };
}

describe('Seed Pack Schema v1 & Privacy Guardrails', () => {
  it('validates a compliant biomind_seed_pack_v1 payload and normalizes seed ids', () => {
    expect(normalizeSeedId('  Solar Mesh! v2  ')).toBe('solar_mesh_v2');
    const json = JSON.stringify(makeValidPack());
    const result = parseSeedPackJson(json);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.normalizedSeeds).toHaveLength(2);
    expect(result.normalizedSeeds[0].id).toBe('solar_mesh');
    expect(result.normalizedSeeds[0].weight).toBe(0.72);
    expect(result.normalizedSeeds[0].color).toBe('#88d59a');
    expect(result.normalizedSeeds[1].id).toBe('quantum_echo');
    expect(result.normalizedSeeds[1].color).toBeTruthy();
  });

  it('rejects files or payloads exceeding 500 KB', () => {
    const valid = JSON.stringify(makeValidPack());
    const overSized = parseSeedPackJson(valid, MAX_SEED_PACK_BYTES + 1);
    expect(overSized.ok).toBe(false);
    if (!overSized.ok) {
      expect(overSized.error).toMatch(/500 KB/);
    }
    const hugePad = ' '.repeat(MAX_SEED_PACK_BYTES + 64);
    const overBytes = parseSeedPackJson(`${valid}${hugePad}`);
    expect(overBytes.ok).toBe(false);
  });

  it('rejects payloads containing forbidden raw chat / Takeout keys anywhere nested', () => {
    for (const forbidden of ['titleUrl', 'safeHtmlItem', 'subtitles', 'messages', 'transcript']) {
      const payload = makeValidPack({
        seeds: [
          {
            id: 'risk_test',
            label: 'Risk Test',
            category: 'cognition',
            weight: 0.4,
            [forbidden]: 'should-be-blocked',
          },
        ],
      });
      const res = validateSeedPack(payload);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.toLowerCase()).toContain(forbidden.toLowerCase());
      }
    }
  });

  it('rejects > 50 seeds, out-of-range weights, invalid sources, and bad timestamps', () => {
    const tooMany = Array.from({ length: MAX_SEEDS_PER_IMPORT + 1 }, (_, i) => ({
      id: `seed_${i}`,
      label: `Seed ${i}`,
      category: 'cognition',
      weight: 0.5,
    }));
    expect(validateSeedPack(makeValidPack({ seeds: tooMany })).ok).toBe(false);
    expect(validateSeedPack(makeValidPack({ source: 'unknown_source' })).ok).toBe(false);
    expect(validateSeedPack(makeValidPack({ generatedAt: 'not-a-date' })).ok).toBe(false);
    expect(
      validateSeedPack(
        makeValidPack({
          seeds: [{ id: 'bad_w', label: 'Bad W', category: 'eco', weight: 1.5 }],
        }),
      ).ok,
    ).toBe(false);
    expect(
      validateSeedPack(
        makeValidPack({
          seeds: [{ id: 'low_w', label: 'Low W', category: 'eco', weight: 0.05 }],
        }),
      ).ok,
    ).toBe(false);
  });

  it('deduplicates by normalized id, upgrades weight only when higher, and drops canopy spores', () => {
    const initial = parseSeedPackJson(JSON.stringify(makeValidPack()));
    expect(initial.ok).toBe(true);
    if (!initial.ok) return;

    const mergedOnce = mergeCustomSeeds([], initial.normalizedSeeds);
    expect(mergedOnce.added).toHaveLength(2);
    expect(mergedOnce.updated).toHaveLength(0);

    const incomingMixed = parseSeedPackJson(
      JSON.stringify(
        makeValidPack({
          seeds: [
            { id: 'solar-mesh', label: 'Solar Mesh Low', category: 'environment', weight: 0.3 },
            { id: 'QUANTUM_ECHO', label: 'Quantum Echo Pro', category: 'cognition', weight: 0.9 },
            { id: 'bio_bridge', label: 'Bio Bridge', category: 'structure', weight: 0.65 },
          ],
        }),
      ),
    );
    expect(incomingMixed.ok).toBe(true);
    if (!incomingMixed.ok) return;

    const mergedTwice = mergeCustomSeeds(mergedOnce.merged, incomingMixed.normalizedSeeds);
    expect(mergedTwice.added).toHaveLength(1);
    expect(mergedTwice.updated).toHaveLength(1);
    expect(mergedTwice.unchangedCount).toBe(1);
    expect(mergedTwice.merged.find((s) => s.id === 'solar_mesh')?.weight).toBe(0.72);
    expect(mergedTwice.merged.find((s) => s.id === 'quantum_echo')?.weight).toBe(0.9);

    const state = createInitialState();
    const sporesBefore = state.spores.length;
    const outcome = mergeAndDropCustomSeeds(state, incomingMixed.normalizedSeeds);
    expect(outcome.spawnedCount).toBe(3);
    expect(state.spores.length).toBeGreaterThanOrEqual(sporesBefore + 3);
    expect(state.customSeeds?.length).toBe(3);
  });

  it('loads legacy TASK-001 localStorage saves lacking customSeeds backward-compatibly', () => {
    const storage = new MemoryStorage();
    const state = createInitialState();
    saveTerrarium(state, 'auto', storage, 1_700_000_000_000);
    const raw = JSON.parse(storage.getItem(STORAGE_KEY) ?? '{}');
    delete raw.state.customSeeds;
    storage.setItem(STORAGE_KEY, JSON.stringify(raw));

    const loaded = loadTerrarium(storage);
    expect(loaded.corrupted).toBe(false);
    expect(loaded.payload).not.toBeNull();
    expect(loaded.payload?.state.customSeeds).toEqual([]);
  });
});
