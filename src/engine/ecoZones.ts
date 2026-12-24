import type { EcoZoneId, StructureZoneId } from './types';

export const WORLD_SCALE = 1.5;

// Legacy TASK-001/002/003 dome dimensions for backward-compatible migration
export const LEGACY_WORLD_WIDTH = 1200;
export const LEGACY_WORLD_HEIGHT = 1000;
export const LEGACY_DOME_CX = 600;
export const LEGACY_DOME_CY = 512;
export const LEGACY_DOME_RADIUS = 456;

// Expanded 1.5x living world dimensions
export const WORLD_WIDTH = 1800;
export const WORLD_HEIGHT = 1500;
export const DOME_CX = 900;
export const DOME_CY = 768;
export const DOME_RADIUS = 684;

export const SKY_MAX_Y = Math.round(325 * WORLD_SCALE);
export const LEDGE_MAX_Y = Math.round(475 * WORLD_SCALE);
export const PLATEAU_MAX_Y = Math.round(678 * WORLD_SCALE);

export const LEFT_LEDGE_MIN_X = Math.round(185 * WORLD_SCALE);
export const LEFT_LEDGE_MAX_X = Math.round(438 * WORLD_SCALE);
export const RIGHT_LEDGE_MIN_X = Math.round(762 * WORLD_SCALE);
export const RIGHT_LEDGE_MAX_X = Math.round(1015 * WORLD_SCALE);

export const WATERFALL_LEFT_X = Math.round(428 * WORLD_SCALE);
export const WATERFALL_RIGHT_X = Math.round(772 * WORLD_SCALE);

export const BASIN_POOL_LEFT_X = Math.round(392 * WORLD_SCALE);
export const BASIN_POOL_RIGHT_X = Math.round(808 * WORLD_SCALE);
export const BASIN_FLOOR_Y = Math.round(928 * WORLD_SCALE);

export const PLATEAU_MIN_X = Math.round(215 * WORLD_SCALE);
export const PLATEAU_MAX_X = Math.round(985 * WORLD_SCALE);

export const ZONE_STRUCTURE_CAPS: Record<StructureZoneId, number> = {
  left_ledge: 4,
  plateau: 8,
  right_ledge: 4,
  basin_underground: 8,
};

export const ALL_STRUCTURE_ZONES: readonly StructureZoneId[] = [
  'left_ledge',
  'plateau',
  'right_ledge',
  'basin_underground',
];

export function getZoneAt(x: number, y: number): EcoZoneId {
  void x;
  if (y < SKY_MAX_Y) return 'sky';
  if (y < LEDGE_MAX_Y) return 'ledge';
  if (y < PLATEAU_MAX_Y) return 'plateau';
  return 'basin';
}

export function getZoneLabel(zone: EcoZoneId): string {
  switch (zone) {
    case 'sky':
      return 'Sky Canopy';
    case 'ledge':
      return 'Upper Windy Ledge';
    case 'plateau':
      return 'Central Moss Plateau';
    case 'basin':
      return 'Underground Root Basin';
  }
}

export function getStructureZoneLabelTh(zone: StructureZoneId): string {
  switch (zone) {
    case 'left_ledge':
      return 'ผาซ้าย';
    case 'plateau':
      return 'ลานมอส';
    case 'right_ledge':
      return 'ผาขวา';
    case 'basin_underground':
      return 'บ่อรากไม้';
  }
}

export function getPlateauSurfaceY(x: number): number {
  const lx = x / WORLD_SCALE;
  const t = (lx - LEGACY_DOME_CX) / 380;
  const bowl = Math.pow(Math.min(Math.abs(t), 1.15), 2) * 16;
  const gentleWave = Math.sin(lx * 0.015) * 6 + Math.cos(lx * 0.008) * 4;
  return (624 - bowl * 0.35 + gentleWave) * WORLD_SCALE;
}

export function getLedgeSurfaceY(x: number): number | null {
  if (x >= LEFT_LEDGE_MIN_X && x <= LEFT_LEDGE_MAX_X) {
    const t = (x - LEFT_LEDGE_MIN_X) / (LEFT_LEDGE_MAX_X - LEFT_LEDGE_MIN_X);
    return (396 + Math.sin(t * Math.PI * 1.4) * 10 + t * 14) * WORLD_SCALE;
  }
  if (x >= RIGHT_LEDGE_MIN_X && x <= RIGHT_LEDGE_MAX_X) {
    const t = (x - RIGHT_LEDGE_MIN_X) / (RIGHT_LEDGE_MAX_X - RIGHT_LEDGE_MIN_X);
    return (410 - t * 14 + Math.sin(t * Math.PI * 1.5) * 8) * WORLD_SCALE;
  }
  return null;
}

export function getBasinWaterSurfaceY(waterLevel: number): number {
  const clamped = Math.max(0.15, Math.min(1, waterLevel));
  // Higher water level pushes the surface upward (smaller y)
  return (878 - clamped * 82) * WORLD_SCALE;
}

export function getStructureZoneBounds(zone: StructureZoneId): { minX: number; maxX: number } {
  switch (zone) {
    case 'left_ledge':
      return {
        minX: LEFT_LEDGE_MIN_X + 34,
        maxX: LEFT_LEDGE_MAX_X - 36,
      };
    case 'right_ledge':
      return {
        minX: RIGHT_LEDGE_MIN_X + 36,
        maxX: RIGHT_LEDGE_MAX_X - 34,
      };
    case 'basin_underground':
      return {
        minX: Math.round(320 * WORLD_SCALE),
        maxX: Math.round(880 * WORLD_SCALE),
      };
    case 'plateau':
    default:
      return {
        minX: PLATEAU_MIN_X + 80,
        maxX: PLATEAU_MAX_X - 80,
      };
  }
}

export function clampStructureXToZone(zone: StructureZoneId, x: number): number {
  const bounds = getStructureZoneBounds(zone);
  return Math.max(bounds.minX, Math.min(bounds.maxX, x));
}

export function getStructureAnchorY(
  zone: StructureZoneId,
  x: number,
  waterLevel = 0.42,
): number {
  const clampedX = clampStructureXToZone(zone, x);
  switch (zone) {
    case 'left_ledge':
    case 'right_ledge':
      return getLedgeSurfaceY(clampedX) ?? 402 * WORLD_SCALE;
    case 'basin_underground': {
      // Anchor underground bio-filters/collectors cleanly along cavern floor / shoreline
      const norm = Math.abs(clampedX - DOME_CX) / (280 * WORLD_SCALE);
      if (norm > 0.72) {
        return Math.round(818 * WORLD_SCALE);
      }
      const waterY = getBasinWaterSurfaceY(waterLevel);
      return Math.min(BASIN_FLOOR_Y - 46, Math.max(waterY + 18, Math.round(852 * WORLD_SCALE)));
    }
    case 'plateau':
    default:
      return getPlateauSurfaceY(clampedX);
  }
}

export function getStructureZoneAt(x: number, y: number): StructureZoneId {
  if (y >= PLATEAU_MAX_Y) return 'basin_underground';
  if (y < LEDGE_MAX_Y) {
    if (x < DOME_CX) return 'left_ledge';
    return 'right_ledge';
  }
  return 'plateau';
}

export function migrateLegacyCoord(x: number, y: number): { x: number; y: number } {
  const dx = x - LEGACY_DOME_CX;
  const dy = y - LEGACY_DOME_CY;
  return {
    x: DOME_CX + dx * WORLD_SCALE,
    y: DOME_CY + dy * WORLD_SCALE,
  };
}

export function getDomeInnerSpanAtY(y: number, margin = 36): { minX: number; maxX: number } {
  const dy = y - DOME_CY;
  const r = Math.max(60, DOME_RADIUS - margin);
  if (Math.abs(dy) >= r) {
    return { minX: DOME_CX - 60, maxX: DOME_CX + 60 };
  }
  const half = Math.sqrt(r * r - dy * dy);
  return { minX: DOME_CX - half, maxX: DOME_CX + half };
}

export function clampToDome(
  x: number,
  y: number,
  margin = 42,
): { x: number; y: number; clamped: boolean } {
  const maxR = Math.max(60, DOME_RADIUS - margin);
  const dx = x - DOME_CX;
  const dy = y - DOME_CY;
  const distSq = dx * dx + dy * dy;
  if (distSq <= maxR * maxR) {
    return { x, y, clamped: false };
  }
  const dist = Math.sqrt(distSq) || 1;
  return {
    x: DOME_CX + (dx / dist) * maxR,
    y: DOME_CY + (dy / dist) * maxR,
    clamped: true,
  };
}

export interface ZoneExposure {
  pm25Factor: number;
  rainFactor: number;
  windFactor: number;
  energyDrainFactor: number;
  discoveryBonus: number;
}

export function getZoneExposure(zone: EcoZoneId): ZoneExposure {
  switch (zone) {
    case 'sky':
      return {
        pm25Factor: 1.25,
        rainFactor: 1.25,
        windFactor: 1.35,
        energyDrainFactor: 1.15,
        discoveryBonus: 1.5,
      };
    case 'ledge':
      return {
        pm25Factor: 1.1,
        rainFactor: 1.05,
        windFactor: 1.2,
        energyDrainFactor: 1.05,
        discoveryBonus: 1.35,
      };
    case 'plateau':
      return {
        pm25Factor: 0.72,
        rainFactor: 0.65,
        windFactor: 0.45,
        energyDrainFactor: 0.8,
        discoveryBonus: 1.0,
      };
    case 'basin':
      return {
        pm25Factor: 0.2,
        rainFactor: 0.15,
        windFactor: 0.1,
        energyDrainFactor: 0.52,
        discoveryBonus: 0.7,
      };
  }
}
