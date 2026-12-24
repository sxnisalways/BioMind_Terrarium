import type { EcoZoneId } from './types';

export const WORLD_WIDTH = 1200;
export const WORLD_HEIGHT = 1000;
export const DOME_CX = 600;
export const DOME_CY = 512;
export const DOME_RADIUS = 456;

export const SKY_MAX_Y = 325;
export const LEDGE_MAX_Y = 475;
export const PLATEAU_MAX_Y = 678;

export const LEFT_LEDGE_MIN_X = 185;
export const LEFT_LEDGE_MAX_X = 438;
export const RIGHT_LEDGE_MIN_X = 762;
export const RIGHT_LEDGE_MAX_X = 1015;

export const WATERFALL_LEFT_X = 428;
export const WATERFALL_RIGHT_X = 772;

export const BASIN_POOL_LEFT_X = 392;
export const BASIN_POOL_RIGHT_X = 808;
export const BASIN_FLOOR_Y = 928;

export const PLATEAU_MIN_X = 215;
export const PLATEAU_MAX_X = 985;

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

export function getPlateauSurfaceY(x: number): number {
  const t = (x - DOME_CX) / 380;
  const bowl = Math.pow(Math.min(Math.abs(t), 1.15), 2) * 16;
  const gentleWave = Math.sin(x * 0.015) * 6 + Math.cos(x * 0.008) * 4;
  return 624 - bowl * 0.35 + gentleWave;
}

export function getLedgeSurfaceY(x: number): number | null {
  if (x >= LEFT_LEDGE_MIN_X && x <= LEFT_LEDGE_MAX_X) {
    const t = (x - LEFT_LEDGE_MIN_X) / (LEFT_LEDGE_MAX_X - LEFT_LEDGE_MIN_X);
    return 396 + Math.sin(t * Math.PI * 1.4) * 10 + t * 14;
  }
  if (x >= RIGHT_LEDGE_MIN_X && x <= RIGHT_LEDGE_MAX_X) {
    const t = (x - RIGHT_LEDGE_MIN_X) / (RIGHT_LEDGE_MAX_X - RIGHT_LEDGE_MIN_X);
    return 410 - t * 14 + Math.sin(t * Math.PI * 1.5) * 8;
  }
  return null;
}

export function getBasinWaterSurfaceY(waterLevel: number): number {
  const clamped = Math.max(0.15, Math.min(1, waterLevel));
  // Higher water level pushes the surface upward (smaller y)
  return 878 - clamped * 82;
}

export function getDomeInnerSpanAtY(y: number, margin = 24): { minX: number; maxX: number } {
  const dy = y - DOME_CY;
  const r = Math.max(40, DOME_RADIUS - margin);
  if (Math.abs(dy) >= r) {
    return { minX: DOME_CX - 40, maxX: DOME_CX + 40 };
  }
  const half = Math.sqrt(r * r - dy * dy);
  return { minX: DOME_CX - half, maxX: DOME_CX + half };
}

export function clampToDome(
  x: number,
  y: number,
  margin = 28,
): { x: number; y: number; clamped: boolean } {
  const maxR = Math.max(40, DOME_RADIUS - margin);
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
