import { DOME_CX, DOME_CY, DOME_RADIUS, WORLD_HEIGHT, WORLD_WIDTH } from './ecoZones';
import type { CameraState } from './types';

export const MIN_ZOOM = 0.45;
export const MAX_ZOOM = 2.6;

export function createInitialCamera(viewportW: number, viewportH: number): CameraState {
  return computePresetCamera(viewportW, viewportH);
}

export function computePresetCamera(viewportW: number, viewportH: number): CameraState {
  const safeW = Math.max(240, viewportW);
  const safeH = Math.max(240, viewportH);
  const isPortraitPhone = safeW < 768 || safeH > safeW * 1.12;

  if (isPortraitPhone) {
    // Auto-frame the Central Moss Plateau at a comfortable readable scale
    // while allowing vertical pan across Sky Canopy and Root Basin.
    const zoom = clampZoom(safeW / 640);
    return {
      x: DOME_CX,
      y: 590,
      zoom,
      targetX: DOME_CX,
      targetY: 590,
      targetZoom: zoom,
    };
  }

  // Landscape iPad & Desktop: frame entire cross-section dome generously with clean HUD clearance
  const domeSpan = DOME_RADIUS * 2 + 24;
  const usableW = Math.max(200, safeW - 36);
  const usableH = Math.max(200, safeH - 108);
  const zoom = clampZoom(Math.min(usableW / domeSpan, usableH / domeSpan));
  const centerY = DOME_CY - 4;
  return {
    x: DOME_CX,
    y: centerY,
    zoom,
    targetX: DOME_CX,
    targetY: centerY,
    targetZoom: zoom,
  };
}

export function clampZoom(zoom: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
}

export function clampCamera(camera: CameraState): CameraState {
  const z = clampZoom(camera.targetZoom);
  const minX = 120;
  const maxX = WORLD_WIDTH - 120;
  const minY = 120;
  const maxY = WORLD_HEIGHT - 80;
  return {
    x: Math.max(minX, Math.min(maxX, camera.x)),
    y: Math.max(minY, Math.min(maxY, camera.y)),
    zoom: clampZoom(camera.zoom),
    targetX: Math.max(minX, Math.min(maxX, camera.targetX)),
    targetY: Math.max(minY, Math.min(maxY, camera.targetY)),
    targetZoom: z,
  };
}

export function applyPan(camera: CameraState, dxScreen: number, dyScreen: number): CameraState {
  const z = Math.max(MIN_ZOOM, camera.zoom);
  return clampCamera({
    ...camera,
    targetX: camera.targetX - dxScreen / z,
    targetY: camera.targetY - dyScreen / z,
    x: camera.x - dxScreen / z,
    y: camera.y - dyScreen / z,
  });
}

export function applyZoomAt(
  camera: CameraState,
  factor: number,
  screenX: number,
  screenY: number,
  viewportW: number,
  viewportH: number,
): CameraState {
  const before = screenToWorld(camera, screenX, screenY, viewportW, viewportH);
  const nextZoom = clampZoom(camera.targetZoom * factor);
  const tempCam: CameraState = { ...camera, zoom: nextZoom, targetZoom: nextZoom };
  const after = screenToWorld(tempCam, screenX, screenY, viewportW, viewportH);
  const dx = before.x - after.x;
  const dy = before.y - after.y;
  return clampCamera({
    ...camera,
    x: camera.x + dx,
    y: camera.y + dy,
    targetX: camera.targetX + dx,
    targetY: camera.targetY + dy,
    zoom: nextZoom,
    targetZoom: nextZoom,
  });
}

export function stepCameraSmoothing(camera: CameraState, dt: number): CameraState {
  const alpha = 1 - Math.exp(-Math.min(0.1, dt) * 14);
  return {
    ...camera,
    x: camera.x + (camera.targetX - camera.x) * alpha,
    y: camera.y + (camera.targetY - camera.y) * alpha,
    zoom: camera.zoom + (camera.targetZoom - camera.zoom) * alpha,
  };
}

export function worldToScreen(
  camera: CameraState,
  worldX: number,
  worldY: number,
  viewportW: number,
  viewportH: number,
): { x: number; y: number } {
  return {
    x: (worldX - camera.x) * camera.zoom + viewportW * 0.5,
    y: (worldY - camera.y) * camera.zoom + viewportH * 0.5,
  };
}

export function screenToWorld(
  camera: CameraState,
  screenX: number,
  screenY: number,
  viewportW: number,
  viewportH: number,
): { x: number; y: number } {
  const z = Math.max(0.01, camera.zoom);
  return {
    x: (screenX - viewportW * 0.5) / z + camera.x,
    y: (screenY - viewportH * 0.5) / z + camera.y,
  };
}
