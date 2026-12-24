import { describe, expect, it } from 'vitest';
import { computePresetCamera } from '../src/engine/camera';
import {
  DOME_CX,
  DOME_CY,
  DOME_RADIUS,
  LEGACY_DOME_CX,
  LEGACY_DOME_CY,
  WORLD_HEIGHT,
  WORLD_SCALE,
  WORLD_WIDTH,
  ZONE_STRUCTURE_CAPS,
  getStructureAnchorY,
  getStructureZoneBounds,
} from '../src/engine/ecoZones';
import {
  MAX_ACTIVE_BOTS,
  MAX_ACTIVE_STRUCTURES,
  MAX_STRUCTURE_TIER,
  MIN_ACTIVE_BOTS,
  createInitialState,
  createStructure,
  getStructureZoneCounts,
  tryPlaceOrUpgradeStructure,
} from '../src/engine/simulation';
import { STORAGE_KEY, loadTerrarium } from '../src/engine/storage';
import { MAX_BOTS, MAX_STRUCTURES, MIN_BOTS, type StructureZoneId } from '../src/engine/types';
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

describe('TASK-004 World Expansion, Multi-Zone Capacity & Legacy Migration', () => {
  it('exports canonical capacity constants (24 structures, 24 bots, min 3)', () => {
    expect(MAX_STRUCTURES).toBe(24);
    expect(MAX_ACTIVE_STRUCTURES).toBe(24);
    expect(MAX_BOTS).toBe(24);
    expect(MAX_ACTIVE_BOTS).toBe(24);
    expect(MIN_BOTS).toBe(3);
    expect(MIN_ACTIVE_BOTS).toBe(3);
    expect(MAX_STRUCTURE_TIER).toBe(4);
    expect(ZONE_STRUCTURE_CAPS).toEqual({
      left_ledge: 4,
      plateau: 8,
      right_ledge: 4,
      basin_underground: 8,
    });
  });

  it('uses 1.5x expanded world geometry and bounds camera framing cleanly', () => {
    expect(WORLD_SCALE).toBe(1.5);
    expect(WORLD_WIDTH).toBe(1800);
    expect(WORLD_HEIGHT).toBe(1500);
    expect(DOME_CX).toBe(900);
    expect(DOME_CY).toBe(768);
    expect(DOME_RADIUS).toBe(684);

    const desktop = computePresetCamera(1280, 800);
    const ipad = computePresetCamera(1024, 768);
    const iphone = computePresetCamera(390, 844);

    expect(desktop.zoom).toBeGreaterThan(0.28);
    expect(desktop.zoom).toBeLessThan(1);
    expect(ipad.zoom).toBeGreaterThan(0.28);
    expect(iphone.zoom).toBeGreaterThan(0.28);
    expect(desktop.x).toBe(DOME_CX);
    expect(ipad.x).toBe(DOME_CX);
    expect(iphone.x).toBe(DOME_CX);
  });

  it('enforces per-zone caps (4/8/4/8) and keeps structures anchored on valid terrain surfaces', () => {
    const state = createInitialState();
    const kinds = ['moss_filter_tower', 'rain_dome', 'acoustic_shrine', 'wind_arch'] as const;
    const zones: StructureZoneId[] = [
      'left_ledge',
      'plateau',
      'right_ledge',
      'basin_underground',
    ];

    for (const zone of zones) {
      const bounds = getStructureZoneBounds(zone);
      const cap = ZONE_STRUCTURE_CAPS[zone];
      for (let i = 0; i < cap + 2; i++) {
        const x = bounds.minX + ((bounds.maxX - bounds.minX) * (i + 0.5)) / (cap + 2);
        tryPlaceOrUpgradeStructure(state, kinds[i % kinds.length], x, 'Exp-1-G1', zone);
      }
    }

    const counts = getStructureZoneCounts(state);
    expect(counts.left_ledge).toBeLessThanOrEqual(4);
    expect(counts.plateau).toBeLessThanOrEqual(8);
    expect(counts.right_ledge).toBeLessThanOrEqual(4);
    expect(counts.basin_underground).toBeLessThanOrEqual(8);
    expect(state.structures.length).toBeLessThanOrEqual(24);

    for (const st of state.structures) {
      const zone = st.zone!;
      const bounds = getStructureZoneBounds(zone);
      expect(st.x).toBeGreaterThanOrEqual(bounds.minX);
      expect(st.x).toBeLessThanOrEqual(bounds.maxX);
      const expectedY = getStructureAnchorY(zone, st.x, state.waterLevel);
      expect(Math.abs(st.y - expectedY)).toBeLessThan(1.5);
    }
  });

  it('upgrades overflow structures to Tier 4 Master and grants permanent global ecosystem buffs', () => {
    const state = createInitialState();
    const zones: StructureZoneId[] = [
      'left_ledge',
      'plateau',
      'right_ledge',
      'basin_underground',
    ];
    const kinds = ['moss_filter_tower', 'rain_dome', 'acoustic_shrine', 'wind_arch'] as const;

    // Fill all 24 slots across the 4 zones directly at Tier 4 Master
    let idx = 0;
    for (const zone of zones) {
      const bounds = getStructureZoneBounds(zone);
      const cap = ZONE_STRUCTURE_CAPS[zone];
      for (let i = 0; i < cap; i++) {
        const x = bounds.minX + ((bounds.maxX - bounds.minX) * (i + 0.5)) / cap;
        state.structures.push(createStructure(state, kinds[idx % kinds.length], x, 'Mst-1-G5', 4, zone));
        idx += 1;
      }
    }

    expect(state.structures).toHaveLength(24);
    expect(state.globalBuffLevel ?? 0).toBe(0);

    // Overflow placement should convert cleanly into global ecosystem buff without exceeding 24
    tryPlaceOrUpgradeStructure(state, 'moss_filter_tower', DOME_CX, 'Mst-2-G6');
    expect(state.structures).toHaveLength(24);
    expect(state.globalBuffLevel).toBeGreaterThanOrEqual(1);
    expect(state.filterBonus).toBeGreaterThan(0);
    expect(state.waterRetentionBonus).toBeGreaterThan(0);
  });

  it('migrates legacy TASK-003 saves cleanly into 1.5x dome without corruption', () => {
    const storage = new MemoryStorage();
    const fresh = createInitialState();
    // Simulate legacy TASK-003 payload (no worldScale, no buff fields, no structure.zone, legacy coords)
    const legacyState = {
      ...fresh,
      maxGeneration: 19,
      discoveredSeeds: ['moss', 'pm25', 'rain'],
      bots: fresh.bots.slice(0, 3).map((b, i) => ({
        ...b,
        x: LEGACY_DOME_CX + (i - 1) * 90,
        y: LEGACY_DOME_CY + 90,
      })),
      structures: [
        {
          id: 'str-legacy-1',
          kind: 'moss_filter_tower',
          x: LEGACY_DOME_CX - 60,
          y: 622,
          tier: 2,
          integrity: 120,
          maxIntegrity: 145,
          lastVisitedSec: 10,
          createdAtSec: 0,
          builderLineageId: 'Leg-1-G5',
          pulsePhase: 0,
        },
      ],
    };
    delete (legacyState as Record<string, unknown>).worldScale;
    delete (legacyState as Record<string, unknown>).globalBuffLevel;
    delete (legacyState as Record<string, unknown>).filterBonus;
    delete (legacyState as Record<string, unknown>).waterRetentionBonus;

    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        savedAt: Date.now(),
        weatherOverride: 'auto',
        state: legacyState,
      }),
    );

    const loaded = loadTerrarium(storage);
    expect(loaded.corrupted).toBe(false);
    expect(loaded.payload).not.toBeNull();

    const migrated = loaded.payload!.state;
    expect(migrated.worldScale).toBe(1.5);
    expect(migrated.maxGeneration).toBe(19);
    expect(migrated.discoveredSeeds).toEqual(['moss', 'pm25', 'rain']);
    expect(migrated.globalBuffLevel).toBe(0);

    for (const bot of migrated.bots) {
      const dist = Math.hypot(bot.x - DOME_CX, bot.y - DOME_CY);
      expect(dist).toBeLessThanOrEqual(DOME_RADIUS);
    }
    expect(migrated.structures).toHaveLength(1);
    expect(migrated.structures[0].zone).toBeDefined();
    expect(Math.hypot(migrated.structures[0].x - DOME_CX, migrated.structures[0].y - DOME_CY)).toBeLessThanOrEqual(DOME_RADIUS);
  });
});
