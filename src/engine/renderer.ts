import { getSeedById } from '../data/starterSeeds';
import {
  DOME_CX,
  DOME_CY,
  DOME_RADIUS,
  LEGACY_DOME_CX,
  LEGACY_DOME_CY,
  LEGACY_DOME_RADIUS,
  WORLD_SCALE,
  getStructureZoneAt,
} from './ecoZones';
import { deriveMorphology, drawCreature, type GlowSpriteMap } from './morphology';
import { selectVisibleThoughtBubbles } from './thoughts';
import type {
  CameraState,
  FloatingSpore,
  Structure,
  TerrariumState,
  WeatherData,
} from './types';

const INK = '#232026';

interface ViewBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function getVisibleWorldBounds(
  camera: CameraState,
  viewportW: number,
  viewportH: number,
  pad = 120,
): ViewBounds {
  const z = Math.max(0.18, camera.zoom);
  const halfW = viewportW * 0.5 / z;
  const halfH = viewportH * 0.5 / z;
  return {
    minX: camera.x - halfW - pad,
    maxX: camera.x + halfW + pad,
    minY: camera.y - halfH - pad,
    maxY: camera.y + halfH + pad,
  };
}

function isInView(x: number, y: number, bounds: ViewBounds): boolean {
  return x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY;
}

// Scenic backdrop uses the original 1200x1000 coordinate frame scaled cleanly by WORLD_SCALE (1.5x)
const SCENE_CX = LEGACY_DOME_CX;
const SCENE_CY = LEGACY_DOME_CY;
const SCENE_RADIUS = LEGACY_DOME_RADIUS;
const SCENE_LEFT_LEDGE_MAX_X = 438;
const SCENE_RIGHT_LEDGE_MIN_X = 762;
const SCENE_WATERFALL_LEFT_X = 428;
const SCENE_WATERFALL_RIGHT_X = 772;
const SCENE_BASIN_POOL_LEFT_X = 392;
const SCENE_BASIN_POOL_RIGHT_X = 808;
const SCENE_BASIN_FLOOR_Y = 928;

function getScenePlateauSurfaceY(lx: number): number {
  const t = (lx - SCENE_CX) / 380;
  const bowl = Math.pow(Math.min(Math.abs(t), 1.15), 2) * 16;
  const gentleWave = Math.sin(lx * 0.015) * 6 + Math.cos(lx * 0.008) * 4;
  return 624 - bowl * 0.35 + gentleWave;
}

function getSceneBasinWaterSurfaceY(waterLevel: number): number {
  const clamped = Math.max(0.15, Math.min(1, waterLevel));
  return 878 - clamped * 82;
}

export function getClampedDpr(rawDpr?: number): number {
  const candidate =
    rawDpr !== undefined
      ? rawDpr
      : typeof window !== 'undefined'
        ? window.devicePixelRatio || 1
        : 1;
  if (!Number.isFinite(candidate) || candidate < 1) return 1;
  return Math.min(candidate, 2);
}

function createRadialGlowSprite(
  innerColor: string,
  midColor: string,
  outerColor: string,
  size = 128,
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const gctx = c.getContext('2d');
  if (gctx) {
    const half = size * 0.5;
    const grad = gctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.42, midColor);
    grad.addColorStop(1, outerColor);
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, size, size);
  }
  return c;
}

export class GlowSpriteCache {
  readonly map: GlowSpriteMap;

  constructor() {
    this.map = {
      amber: createRadialGlowSprite(
        'rgba(255, 240, 178, 0.95)',
        'rgba(246, 199, 104, 0.42)',
        'rgba(246, 199, 104, 0)',
      ),
      cyan: createRadialGlowSprite(
        'rgba(206, 252, 255, 0.95)',
        'rgba(107, 229, 232, 0.42)',
        'rgba(107, 229, 232, 0)',
      ),
      moss: createRadialGlowSprite(
        'rgba(218, 255, 200, 0.85)',
        'rgba(122, 182, 110, 0.36)',
        'rgba(122, 182, 110, 0)',
      ),
      sun: createRadialGlowSprite(
        'rgba(255, 249, 208, 1)',
        'rgba(252, 205, 114, 0.48)',
        'rgba(252, 205, 114, 0)',
        192,
      ),
      moon: createRadialGlowSprite(
        'rgba(232, 244, 255, 0.9)',
        'rgba(164, 198, 236, 0.3)',
        'rgba(164, 198, 236, 0)',
        160,
      ),
      spore: createRadialGlowSprite(
        'rgba(244, 238, 255, 0.9)',
        'rgba(176, 160, 230, 0.36)',
        'rgba(176, 160, 230, 0)',
      ),
      rose: createRadialGlowSprite(
        'rgba(255, 226, 226, 0.86)',
        'rgba(223, 140, 140, 0.35)',
        'rgba(223, 140, 140, 0)',
      ),
    };
  }
}

interface RainDrop {
  x: number;
  y: number;
  speed: number;
  len: number;
  alpha: number;
}

interface DustMote {
  x: number;
  y: number;
  r: number;
  speedX: number;
  phase: number;
}

interface MilestoneSpore {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  glow: 'amber' | 'cyan' | 'moss' | 'spore';
}

export class TerrariumRenderer {
  private glows: GlowSpriteCache;
  private rainDrops: RainDrop[] = [];
  private dustMotes: DustMote[] = [];
  private milestoneSpores: MilestoneSpore[] = [];
  private stars: Array<{ x: number; y: number; r: number; phase: number }> = [];

  constructor() {
    this.glows = new GlowSpriteCache();
    for (let i = 0; i < 110; i++) {
      this.rainDrops.push({
        x: Math.random() * 1200,
        y: Math.random() * 900,
        speed: 360 + Math.random() * 240,
        len: 16 + Math.random() * 20,
        alpha: 0.25 + Math.random() * 0.42,
      });
    }
    for (let i = 0; i < 70; i++) {
      this.dustMotes.push({
        x: SCENE_CX + (Math.random() - 0.5) * SCENE_RADIUS * 1.9,
        y: SCENE_CY + (Math.random() - 0.5) * SCENE_RADIUS * 1.4,
        r: 1.6 + Math.random() * 4.0,
        speedX: 6 + Math.random() * 14,
        phase: Math.random() * Math.PI * 2,
      });
    }
    for (let i = 0; i < 85; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random() * 0.62,
        r: 0.7 + Math.random() * 1.6,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  /**
   * Emits a gentle bioluminescent spore burst inside the glass dome for rare milestone welcomes.
   * Strictly uses pre-rendered offscreen glow sprites (blur-free).
   */
  triggerMilestoneBurst(count = 28): void {
    const palette: Array<'amber' | 'cyan' | 'moss' | 'spore'> = ['amber', 'cyan', 'moss', 'spore'];
    const clampedCount = Math.max(8, Math.min(48, count));
    for (let i = 0; i < clampedCount; i++) {
      const angle = (Math.PI * 2 * i) / clampedCount + (Math.random() - 0.5) * 0.35;
      const speed = 42 + Math.random() * 120;
      const maxLife = 2.4 + Math.random() * 1.6;
      this.milestoneSpores.push({
        x: DOME_CX + (Math.random() - 0.5) * 90,
        y: DOME_CY - 30 + (Math.random() - 0.5) * 60,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 38,
        life: 0,
        maxLife,
        size: 28 + Math.random() * 36,
        glow: palette[i % palette.length],
      });
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    viewportW: number,
    viewportH: number,
    camera: CameraState,
    state: TerrariumState,
    weather: WeatherData,
    selectedBotId: string | null,
    dt: number,
  ): void {
    const timeSec = state.simTimeSec;
    const isNight = !weather.isDay || weather.mode === 'deep_night';
    const nightBoost = weather.mode === 'deep_night' ? 1.0 : !weather.isDay ? 0.75 : 0.0;
    const rainNorm = Math.min(1, weather.precipitationMm / 12);
    const pm25Norm = Math.min(1, weather.pm25 / 120);
    const windFactor = Math.min(2.2, weather.windSpeedKmh / 14);
    const viewBounds = getVisibleWorldBounds(camera, viewportW, viewportH, 130);

    // Advance rain & particulate animation
    for (const drop of this.rainDrops) {
      drop.y += drop.speed * (0.7 + rainNorm * 0.8) * dt;
      drop.x += (weather.windSpeedKmh * 3.8 + 42) * dt;
      if (drop.y > SCENE_CY + SCENE_RADIUS - 30) {
        drop.y = SCENE_CY - SCENE_RADIUS + Math.random() * 45;
        drop.x = SCENE_CX + (Math.random() - 0.5) * SCENE_RADIUS * 1.9;
      }
    }
    for (const mote of this.dustMotes) {
      mote.x += mote.speedX * (0.4 + windFactor * 0.4) * dt;
      if (mote.x > SCENE_CX + SCENE_RADIUS - 20) {
        mote.x = SCENE_CX - SCENE_RADIUS + 20;
      }
    }
    for (let i = this.milestoneSpores.length - 1; i >= 0; i--) {
      const p = this.milestoneSpores[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.985;
      p.vy = p.vy * 0.985 - 6 * dt;
      if (p.life >= p.maxLife) {
        this.milestoneSpores.splice(i, 1);
      }
    }

    // 1. Outer Dusk-to-Parchment Backdrop
    this.drawOuterBackdrop(ctx, viewportW, viewportH, timeSec, nightBoost, rainNorm, pm25Norm);

    // World Camera Transform
    ctx.save();
    ctx.translate(viewportW * 0.5, viewportH * 0.5);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    // Subtle soft ground shadow below glass bio-dome on the parchment desk
    ctx.fillStyle = 'rgba(28, 22, 20, 0.24)';
    ctx.beginPath();
    ctx.ellipse(DOME_CX, DOME_CY + DOME_RADIUS - 20, DOME_RADIUS * 0.62, 50, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft outer paper aura around glass rim
    ctx.fillStyle = isNight ? 'rgba(218, 232, 245, 0.08)' : 'rgba(237, 224, 200, 0.22)';
    ctx.beginPath();
    ctx.arc(DOME_CX, DOME_CY, DOME_RADIUS + 18, 0, Math.PI * 2);
    ctx.fill();

    // Clip everything inside the circular cross-section glass bio-dome
    ctx.save();
    ctx.beginPath();
    ctx.arc(DOME_CX, DOME_CY, DOME_RADIUS, 0, Math.PI * 2);
    ctx.clip();

    // Scenic layers rendered cleanly in 1.5x scaled botanical coordinate frame
    ctx.save();
    ctx.scale(WORLD_SCALE, WORLD_SCALE);

    // 2. Zone 1: Sky / Canopy Gradient + Solar/Lunar Arc + Drifting Clouds
    this.drawSkyZone(ctx, weather, timeSec, nightBoost, rainNorm, pm25Norm);

    // 3. Distant botanical ridges inside dome for atmospheric depth
    this.drawDistantHills(ctx, nightBoost, pm25Norm);

    // 4. Zone 2: Upper Windy Ledges (left & right stone cliffs, stairs, swaying bonsai, waterfalls)
    this.drawUpperLedges(ctx, timeSec, windFactor, rainNorm, nightBoost);

    // 5. Zone 4 background cutaway soil & hanging roots + glowing mushrooms + dynamic water basin
    this.drawUndergroundBasin(ctx, state.waterLevel, timeSec, nightBoost);

    // 6. Zone 3: Central Moss Plateau foreground & hand-drawn grass tufts
    this.drawMossPlateau(ctx, timeSec, windFactor, nightBoost);

    ctx.restore(); // end scenic 1.5x scale

    // 7. Synergy Structures (Tier 1 -> Tier 2 -> Tier 3 -> Tier 4 Master) with viewport culling
    for (const st of state.structures) {
      if (!isInView(st.x, st.y, viewBounds)) continue;
      this.drawStructure(ctx, st, timeSec, nightBoost);
    }

    // 8. Elemental Nutrient Droplets with viewport culling
    for (const n of state.nutrients) {
      if (!isInView(n.x, n.y, viewBounds)) continue;
      const pulse = 0.8 + Math.sin(timeSec * 3.5 + n.ageSec) * 0.2;
      ctx.drawImage(this.glows.map.moss, n.x - 16 * pulse, n.y - 16 * pulse, 32 * pulse, 32 * pulse);
      ctx.fillStyle = '#c8f5b8';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(n.x, n.y, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 9. Floating Jellyfish-like Knowledge Seed Spores with viewport culling
    for (const sp of state.spores) {
      if (!isInView(sp.x, sp.y, viewBounds)) continue;
      this.drawSpore(ctx, sp, state.customSeeds, timeSec, nightBoost);
    }

    // 10. Creatures (Y-sorted so lower foreground creatures overlap cleanly) with viewport culling
    const sortedBots = [...state.bots]
      .filter((b) => isInView(b.x, b.y, viewBounds))
      .sort((a, b) => a.y - b.y);
    for (const bot of sortedBots) {
      const morph = deriveMorphology(bot);
      drawCreature(ctx, bot, morph, timeSec, this.glows.map, bot.id === selectedBotId, nightBoost);
    }

    // 10b. Rare milestone welcome bioluminescent spore burst (pre-rendered glow sprites only)
    if (this.milestoneSpores.length > 0) {
      ctx.save();
      for (const p of this.milestoneSpores) {
        const progress = p.life / Math.max(0.001, p.maxLife);
        const alpha = Math.max(0, Math.sin((1 - progress) * Math.PI * 0.5));
        const half = p.size * 0.5 * (0.7 + progress * 0.5);
        ctx.globalAlpha = alpha * 0.9;
        ctx.drawImage(this.glows.map[p.glow], p.x - half, p.y - half, half * 2, half * 2);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#fff9e6';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.2 + (1 - progress) * 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 11. Weather Particle Overlays & 12. Curved Glass Canopy Ribs (1.5x scaled)
    ctx.save();
    ctx.scale(WORLD_SCALE, WORLD_SCALE);
    if (rainNorm > 0.04) {
      this.drawRainOverlay(ctx, rainNorm, windFactor);
    }
    if (pm25Norm > 0.14) {
      this.drawPm25HazeOverlay(ctx, pm25Norm, timeSec);
    }
    this.drawGlassCanopyOverlay(ctx, nightBoost);
    ctx.restore();

    ctx.restore(); // end dome clip

    // 13. Outer Hand-Drawn Ink Glass Rim (2-pass organic stroke)
    ctx.strokeStyle = INK;
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.arc(DOME_CX, DOME_CY, DOME_RADIUS, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = isNight ? 'rgba(196, 224, 245, 0.42)' : 'rgba(244, 240, 228, 0.65)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(DOME_CX, DOME_CY, DOME_RADIUS - 4.5, 0, Math.PI * 2);
    ctx.stroke();

    // 14. Subtle High-Contrast Floating Thai Thought Bubbles (max 2 total, pure vector ink)
    this.drawThoughtBubbles(ctx, viewportW, viewportH, camera, state, weather, selectedBotId, timeSec);

    ctx.restore(); // end camera transform
  }

  private drawOuterBackdrop(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    timeSec: number,
    nightBoost: number,
    rainNorm: number,
    pm25Norm: number,
  ): void {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (nightBoost > 0.5) {
      grad.addColorStop(0, '#0f1626');
      grad.addColorStop(0.55, '#1d273c');
      grad.addColorStop(0.84, '#443d3f');
      grad.addColorStop(1, '#7e6f5d');
    } else if (pm25Norm > 0.45) {
      grad.addColorStop(0, '#2c2c34');
      grad.addColorStop(0.55, '#594e43');
      grad.addColorStop(1, '#d3c2a3');
    } else if (rainNorm > 0.4) {
      grad.addColorStop(0, '#182334');
      grad.addColorStop(0.55, '#2f3d4e');
      grad.addColorStop(1, '#bdb3a0');
    } else {
      grad.addColorStop(0, '#1c2436');
      grad.addColorStop(0.48, '#384357');
      grad.addColorStop(0.76, '#b8ab95');
      grad.addColorStop(1, '#ede0c8');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Twinkling stars in upper twilight sky corners
    const starAlphaBase = 0.25 + nightBoost * 0.55;
    for (const s of this.stars) {
      const twinkle = 0.55 + Math.sin(timeSec * 1.9 + s.phase) * 0.45;
      ctx.fillStyle = `rgba(244, 240, 224, ${starAlphaBase * twinkle})`;
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawSkyZone(
    ctx: CanvasRenderingContext2D,
    weather: WeatherData,
    timeSec: number,
    nightBoost: number,
    rainNorm: number,
    pm25Norm: number,
  ): void {
    const left = SCENE_CX - SCENE_RADIUS;
    const top = SCENE_CY - SCENE_RADIUS;
    const grad = ctx.createLinearGradient(SCENE_CX, top, SCENE_CX, 635);

    if (nightBoost > 0.65) {
      grad.addColorStop(0, '#0d192b');
      grad.addColorStop(0.5, '#1b314a');
      grad.addColorStop(1, '#2d4d59');
    } else if (rainNorm > 0.45) {
      grad.addColorStop(0, '#2a3a4c');
      grad.addColorStop(0.5, '#4c6578');
      grad.addColorStop(1, '#78969e');
    } else if (pm25Norm > 0.45) {
      grad.addColorStop(0, '#5a4e3e');
      grad.addColorStop(0.55, '#8c775b');
      grad.addColorStop(1, '#b8a27f');
    } else {
      grad.addColorStop(0, '#2c4159');
      grad.addColorStop(0.45, '#5b8196');
      grad.addColorStop(0.82, '#a7c4c2');
      grad.addColorStop(1, '#d8dfc8');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(left, top, SCENE_RADIUS * 2, SCENE_RADIUS * 2);

    // Golden orbital arc for Sun & Crescent Moon
    ctx.save();
    ctx.strokeStyle = 'rgba(246, 206, 120, 0.56)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([8, 7]);
    ctx.beginPath();
    ctx.moveTo(SCENE_CX - 255, 222);
    ctx.quadraticCurveTo(SCENE_CX, 82, SCENE_CX + 255, 222);
    ctx.stroke();
    ctx.setLineDash([]);

    // Arrowhead ends on orbital arc
    const drawOrb = (t: number, isSun: boolean) => {
      const omt = 1 - t;
      const x = omt * omt * (SCENE_CX - 255) + 2 * omt * t * SCENE_CX + t * t * (SCENE_CX + 255);
      const y = omt * omt * 222 + 2 * omt * t * 82 + t * t * 222;
      if (isSun) {
        const size = nightBoost > 0.65 ? 92 : 165;
        ctx.save();
        ctx.globalAlpha = nightBoost > 0.65 ? 0.25 : 0.95;
        ctx.drawImage(this.glows.map.sun, x - size * 0.5, y - size * 0.5, size, size);
        ctx.restore();

        ctx.fillStyle = '#ffebb0';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(x, y, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.save();
        ctx.globalAlpha = nightBoost > 0.5 ? 0.98 : 0.65;
        ctx.drawImage(this.glows.map.moon, x - 64, y - 64, 128, 128);
        ctx.fillStyle = '#eaf2fb';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(x, y, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Cut crescent shadow
        ctx.fillStyle = nightBoost > 0.65 ? '#101f33' : '#3a556b';
        ctx.beginPath();
        ctx.arc(x + 7, y - 3, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };

    const sunT = Math.max(0.14, Math.min(0.86, weather.solarPhase));
    const moonT = Math.max(0.14, Math.min(0.86, (weather.solarPhase + 0.5) % 1));
    if (nightBoost > 0.6) {
      drawOrb(0.24, true);
      drawOrb(0.55, false);
    } else {
      drawOrb(sunT, true);
      drawOrb(moonT, false);
    }
    ctx.restore();

    // Soft watercolor drifting clouds scaled by cloudCoverPct
    const cloudCount = 2 + Math.floor((weather.cloudCoverPct / 100) * 5);
    const cloudAlpha = nightBoost > 0.65 ? 0.14 : rainNorm > 0.4 ? 0.42 : 0.28;
    ctx.fillStyle = rainNorm > 0.4 ? `rgba(116, 134, 148, ${cloudAlpha})` : `rgba(244, 240, 228, ${cloudAlpha})`;
    for (let i = 0; i < cloudCount; i++) {
      const cx = SCENE_CX - 340 + (((timeSec * (8 + i * 2) + i * 165) % 680));
      const cy = 190 + (i % 3) * 44;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 78, 22, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - 32, cy - 10, 42, 18, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 30, cy - 8, 48, 20, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawDistantHills(
    ctx: CanvasRenderingContext2D,
    nightBoost: number,
    pm25Norm: number,
  ): void {
    ctx.fillStyle = nightBoost > 0.65
      ? 'rgba(30, 56, 62, 0.72)'
      : pm25Norm > 0.45
        ? 'rgba(110, 96, 76, 0.58)'
        : 'rgba(104, 138, 122, 0.52)';
    ctx.beginPath();
    ctx.moveTo(SCENE_CX - SCENE_RADIUS, 635);
    ctx.quadraticCurveTo(SCENE_CX - 220, 470, SCENE_CX - 40, 555);
    ctx.quadraticCurveTo(SCENE_CX + 135, 488, SCENE_CX + SCENE_RADIUS, 595);
    ctx.lineTo(SCENE_CX + SCENE_RADIUS, 665);
    ctx.lineTo(SCENE_CX - SCENE_RADIUS, 665);
    ctx.closePath();
    ctx.fill();
  }

  private drawUpperLedges(
    ctx: CanvasRenderingContext2D,
    timeSec: number,
    windFactor: number,
    rainNorm: number,
    nightBoost: number,
  ): void {
    // Organic tapered waterfalls cascading behind plateau edges
    const drawWaterfall = (wx: number, topY: number, bottomY: number) => {
      const topW = 14 + rainNorm * 9;
      const botW = 24 + rainNorm * 14;
      const wGrad = ctx.createLinearGradient(wx, topY, wx, bottomY);
      wGrad.addColorStop(0, 'rgba(210, 246, 252, 0.88)');
      wGrad.addColorStop(0.5, 'rgba(116, 200, 222, 0.78)');
      wGrad.addColorStop(1, 'rgba(228, 252, 255, 0.90)');

      ctx.fillStyle = wGrad;
      ctx.beginPath();
      ctx.moveTo(wx - topW * 0.5, topY);
      ctx.quadraticCurveTo(wx - botW * 0.42, (topY + bottomY) * 0.5, wx - botW * 0.52, bottomY);
      ctx.lineTo(wx + botW * 0.52, bottomY);
      ctx.quadraticCurveTo(wx + botW * 0.42, (topY + bottomY) * 0.5, wx + topW * 0.5, topY);
      ctx.closePath();
      ctx.fill();

      // Animated curved falling streaks
      ctx.strokeStyle = 'rgba(246, 254, 255, 0.74)';
      ctx.lineWidth = 1.9;
      ctx.lineCap = 'round';
      for (let s = 0; s < 4; s++) {
        const frac = (s - 1.5) * 0.25;
        const offset = (timeSec * (135 + s * 14) + s * 43) % Math.max(10, bottomY - topY);
        const y0 = topY + offset;
        const y1 = Math.min(bottomY, y0 + 28 + (s % 2) * 8);
        const spread0 = topW + (botW - topW) * ((y0 - topY) / Math.max(1, bottomY - topY));
        const spread1 = topW + (botW - topW) * ((y1 - topY) / Math.max(1, bottomY - topY));
        ctx.beginPath();
        ctx.moveTo(wx + frac * spread0, y0);
        ctx.lineTo(wx + frac * spread1, y1);
        ctx.stroke();
      }

      // Soft organic ink contour edges (avoiding boxed look)
      ctx.strokeStyle = 'rgba(35, 32, 38, 0.62)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(wx - topW * 0.5, topY);
      ctx.quadraticCurveTo(wx - botW * 0.42, (topY + bottomY) * 0.5, wx - botW * 0.52, bottomY);
      ctx.moveTo(wx + topW * 0.5, topY);
      ctx.quadraticCurveTo(wx + botW * 0.42, (topY + bottomY) * 0.5, wx + botW * 0.52, bottomY);
      ctx.stroke();

      // Splash mist & soft foam cushions at waterfall base
      ctx.drawImage(this.glows.map.cyan, wx - 42, bottomY - 30, 84, 52);
      ctx.fillStyle = 'rgba(232, 252, 255, 0.68)';
      ctx.beginPath();
      ctx.ellipse(wx, bottomY - 2, botW * 0.72, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    };

    drawWaterfall(SCENE_WATERFALL_LEFT_X, 412, getScenePlateauSurfaceY(SCENE_WATERFALL_LEFT_X) + 6);
    drawWaterfall(SCENE_WATERFALL_RIGHT_X, 412, getScenePlateauSurfaceY(SCENE_WATERFALL_RIGHT_X) + 6);

    const traceLeftCliff = () => {
      ctx.beginPath();
      ctx.moveTo(132, 394);
      ctx.bezierCurveTo(212, 378, 342, 388, SCENE_LEFT_LEDGE_MAX_X + 2, 412);
      ctx.bezierCurveTo(
        SCENE_LEFT_LEDGE_MAX_X + 12,
        436,
        SCENE_LEFT_LEDGE_MAX_X - 18,
        466,
        SCENE_LEFT_LEDGE_MAX_X - 24,
        494,
      );
      ctx.bezierCurveTo(408, 526, 404, 558, 392, 594);
      ctx.quadraticCurveTo(382, 622, 336, 626);
      ctx.lineTo(132, 626);
      ctx.closePath();
    };

    // Left Cliff Ledge (soft rounded organic rocky cliff)
    const leftGrad = ctx.createLinearGradient(180, 388, 410, 624);
    if (nightBoost > 0.65) {
      leftGrad.addColorStop(0, '#625852');
      leftGrad.addColorStop(0.55, '#4b433f');
      leftGrad.addColorStop(1, '#393230');
    } else {
      leftGrad.addColorStop(0, '#968775');
      leftGrad.addColorStop(0.55, '#7c6e5f');
      leftGrad.addColorStop(1, '#615548');
    }
    ctx.fillStyle = leftGrad;
    traceLeftCliff();
    ctx.fill();

    // Clipped geological rock strata bands & warm highlights inside left cliff
    ctx.save();
    traceLeftCliff();
    ctx.clip();

    ctx.fillStyle = 'rgba(244, 232, 208, 0.14)';
    ctx.beginPath();
    ctx.moveTo(120, 424);
    ctx.bezierCurveTo(240, 406, 360, 422, 456, 434);
    ctx.lineTo(456, 458);
    ctx.bezierCurveTo(340, 444, 228, 432, 120, 450);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(35, 32, 38, 0.18)';
    ctx.beginPath();
    ctx.moveTo(120, 474);
    ctx.bezierCurveTo(255, 452, 358, 472, 446, 496);
    ctx.lineTo(446, 628);
    ctx.lineTo(120, 628);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(35, 32, 38, 0.16)';
    ctx.beginPath();
    ctx.moveTo(120, 536);
    ctx.bezierCurveTo(242, 514, 344, 536, 424, 560);
    ctx.lineTo(424, 586);
    ctx.bezierCurveTo(334, 562, 238, 544, 120, 566);
    ctx.closePath();
    ctx.fill();

    // Subtle organic strata curves & ink hatching on left cliff
    ctx.strokeStyle = 'rgba(35, 32, 38, 0.28)';
    ctx.lineWidth = 1.25;
    for (let s = 0; s < 3; s++) {
      const sy = 446 + s * 44;
      ctx.beginPath();
      ctx.moveTo(148, sy);
      ctx.bezierCurveTo(245, sy - 14 + s * 4, 342, sy + 12, 418 - s * 10, sy + 20);
      ctx.stroke();
    }
    for (let h = 0; h < 7; h++) {
      const hx = 198 + h * 30;
      const hy = 428 + (h % 2) * 10;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.quadraticCurveTo(hx - 6, hy + 18, hx - 10, hy + 34);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    traceLeftCliff();
    ctx.stroke();

    // Mossy cap overhanging left ledge
    ctx.fillStyle = nightBoost > 0.65 ? '#486c48' : '#78a063';
    ctx.beginPath();
    ctx.moveTo(132, 394);
    ctx.bezierCurveTo(212, 372, 354, 376, SCENE_LEFT_LEDGE_MAX_X + 6, 412);
    ctx.quadraticCurveTo(SCENE_LEFT_LEDGE_MAX_X - 4, 426, SCENE_LEFT_LEDGE_MAX_X - 18, 422);
    ctx.bezierCurveTo(340, 410, 236, 404, 132, 418);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Organic stone steps carved INTO the left cliff slope (seated with undersides & moss accents)
    for (let i = 0; i < 6; i++) {
      const sx = 246 + i * 24;
      const sy = 448 + i * 27;
      const w = 36 + (i % 2) * 4;
      const h = 15 + (i % 2) * 2;
      const tilt = 0.04 * (i % 2 === 0 ? 1 : -0.6);

      ctx.save();
      ctx.translate(sx + w * 0.5, sy + h * 0.5);
      ctx.rotate(tilt);

      // Ambient rock recess shadow beneath step
      ctx.fillStyle = 'rgba(28, 22, 20, 0.34)';
      ctx.beginPath();
      ctx.ellipse(2, h * 0.5 + 1, w * 0.54, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Carved stone slab integrated with rounded organic edges
      ctx.fillStyle = nightBoost > 0.65 ? '#7a6f62' : '#aba08e';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.moveTo(-w * 0.5, -h * 0.1);
      ctx.quadraticCurveTo(-w * 0.45, -h * 0.52, -w * 0.18, -h * 0.52);
      ctx.lineTo(w * 0.28, -h * 0.46);
      ctx.quadraticCurveTo(w * 0.52, -h * 0.4, w * 0.48, h * 0.18);
      ctx.quadraticCurveTo(w * 0.42, h * 0.54, w * 0.1, h * 0.52);
      ctx.lineTo(-w * 0.34, h * 0.48);
      ctx.quadraticCurveTo(-w * 0.52, h * 0.42, -w * 0.5, -h * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Warm top bevel highlight
      ctx.strokeStyle = 'rgba(244, 234, 214, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-w * 0.32, -h * 0.36);
      ctx.quadraticCurveTo(0, -h * 0.42, w * 0.3, -h * 0.32);
      ctx.stroke();

      // Tiny moss tuft tucked onto alternating stone edges
      if (i % 2 === 0) {
        ctx.fillStyle = nightBoost > 0.65 ? '#486c48' : '#7ea866';
        ctx.beginPath();
        ctx.ellipse(-w * 0.34, -h * 0.32, 7, 3.2, -0.25, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    const traceRightCliff = () => {
      ctx.beginPath();
      ctx.moveTo(1068, 394);
      ctx.bezierCurveTo(988, 378, 860, 386, SCENE_RIGHT_LEDGE_MIN_X - 2, 412);
      ctx.bezierCurveTo(
        SCENE_RIGHT_LEDGE_MIN_X - 12,
        440,
        SCENE_RIGHT_LEDGE_MIN_X + 20,
        472,
        SCENE_RIGHT_LEDGE_MIN_X + 26,
        500,
      );
      ctx.bezierCurveTo(796, 534, 804, 566, 816, 596);
      ctx.quadraticCurveTo(826, 622, 874, 626);
      ctx.lineTo(1068, 626);
      ctx.closePath();
    };

    // Right Cliff Ledge (soft rounded organic rocky cliff)
    const rightGrad = ctx.createLinearGradient(1020, 388, 792, 624);
    if (nightBoost > 0.65) {
      rightGrad.addColorStop(0, '#5e544e');
      rightGrad.addColorStop(0.55, '#473f3b');
      rightGrad.addColorStop(1, '#362f2d');
    } else {
      rightGrad.addColorStop(0, '#918271');
      rightGrad.addColorStop(0.55, '#786b5c');
      rightGrad.addColorStop(1, '#5e5245');
    }
    ctx.fillStyle = rightGrad;
    traceRightCliff();
    ctx.fill();

    // Clipped geological rock strata bands & warm highlights inside right cliff
    ctx.save();
    traceRightCliff();
    ctx.clip();

    ctx.fillStyle = 'rgba(244, 232, 208, 0.13)';
    ctx.beginPath();
    ctx.moveTo(1080, 426);
    ctx.bezierCurveTo(960, 408, 845, 424, 750, 438);
    ctx.lineTo(750, 462);
    ctx.bezierCurveTo(862, 446, 972, 434, 1080, 452);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(35, 32, 38, 0.18)';
    ctx.beginPath();
    ctx.moveTo(1080, 478);
    ctx.bezierCurveTo(945, 458, 842, 478, 758, 502);
    ctx.lineTo(758, 628);
    ctx.lineTo(1080, 628);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(35, 32, 38, 0.15)';
    ctx.beginPath();
    ctx.moveTo(1080, 540);
    ctx.bezierCurveTo(960, 520, 862, 540, 782, 566);
    ctx.lineTo(782, 590);
    ctx.bezierCurveTo(868, 566, 966, 548, 1080, 570);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(35, 32, 38, 0.28)';
    ctx.lineWidth = 1.25;
    for (let s = 0; s < 3; s++) {
      const sy = 450 + s * 44;
      ctx.beginPath();
      ctx.moveTo(1052, sy);
      ctx.bezierCurveTo(955, sy - 14 + s * 4, 858, sy + 12, 786 + s * 10, sy + 22);
      ctx.stroke();
    }
    for (let h = 0; h < 7; h++) {
      const hx = SCENE_RIGHT_LEDGE_MIN_X + 34 + h * 30;
      const hy = 432 + (h % 2) * 10;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.quadraticCurveTo(hx + 6, hy + 18, hx + 10, hy + 34);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    traceRightCliff();
    ctx.stroke();

    // Mossy cap overhanging right ledge
    ctx.fillStyle = nightBoost > 0.65 ? '#486c48' : '#78a063';
    ctx.beginPath();
    ctx.moveTo(1068, 394);
    ctx.bezierCurveTo(988, 372, 846, 376, SCENE_RIGHT_LEDGE_MIN_X - 6, 412);
    ctx.quadraticCurveTo(SCENE_RIGHT_LEDGE_MIN_X + 4, 428, SCENE_RIGHT_LEDGE_MIN_X + 20, 424);
    ctx.bezierCurveTo(862, 408, 966, 402, 1068, 418);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Hanging moss vines draping organically from cliff ledges near the waterfalls
    const vineSpecs = [
      { x: 382, y: 416, len: 38, phase: 0.2 },
      { x: 398, y: 414, len: 56, phase: 1.1 },
      { x: 412, y: 416, len: 42, phase: 2.0 },
      { x: 318, y: 410, len: 28, phase: 2.7 },
      { x: 786, y: 416, len: 46, phase: 0.8 },
      { x: 800, y: 414, len: 62, phase: 1.9 },
      { x: 816, y: 416, len: 36, phase: 2.9 },
      { x: 882, y: 410, len: 32, phase: 3.4 },
    ];
    for (const v of vineSpecs) {
      const sway = Math.sin(timeSec * (1.7 + windFactor * 0.9) + v.phase) * (2.5 + windFactor * 3.2);
      ctx.strokeStyle = nightBoost > 0.65 ? '#486e4a' : '#659656';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(v.x, v.y);
      ctx.quadraticCurveTo(v.x + sway * 0.6, v.y + v.len * 0.55, v.x + sway, v.y + v.len);
      ctx.stroke();

      // Tiny teardrop moss leaves along vine
      ctx.fillStyle = nightBoost > 0.65 ? '#5b8a5c' : '#8ab86d';
      for (let d = 1; d <= 3; d++) {
        const frac = d / 3.2;
        const lx = v.x + sway * frac * frac;
        const ly = v.y + v.len * frac;
        ctx.beginPath();
        ctx.ellipse(lx + (d % 2 === 0 ? 3 : -3), ly, 3.2, 1.8, d % 2 === 0 ? 0.5 : -0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Swaying Bonsai / Moss Trees on left & right ledges
    this.drawBonsaiTree(ctx, 255, 388, -1, timeSec, windFactor, nightBoost);
    this.drawBonsaiTree(ctx, 948, 390, 1, timeSec, windFactor, nightBoost);
  }

  private drawBonsaiTree(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    dir: -1 | 1,
    timeSec: number,
    windFactor: number,
    nightBoost: number,
  ): void {
    const sway = Math.sin(timeSec * (1.8 + windFactor * 1.4) + x * 0.02) * (4 + windFactor * 9);
    ctx.save();
    ctx.translate(x, y);

    // Trunk
    ctx.strokeStyle = INK;
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(dir * -18, -32, dir * 14 + sway * 0.35, -74);
    ctx.stroke();

    ctx.strokeStyle = '#6c523c';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Canopy watercolor clusters
    const clusters = [
      { cx: dir * -10 + sway * 0.6, cy: -68, rx: 32, ry: 16 },
      { cx: dir * 22 + sway * 0.85, cy: -84, rx: 38, ry: 18 },
      { cx: dir * 48 + sway, cy: -66, rx: 24, ry: 12 },
    ];
    ctx.fillStyle = nightBoost > 0.65 ? '#4c7552' : '#769e62';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.0;
    for (const c of clusters) {
      ctx.beginPath();
      ctx.ellipse(c.cx, c.cy, c.rx, c.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawMossPlateau(
    ctx: CanvasRenderingContext2D,
    timeSec: number,
    windFactor: number,
    nightBoost: number,
  ): void {
    const left = SCENE_CX - SCENE_RADIUS;
    const right = SCENE_CX + SCENE_RADIUS;

    // Thick lush moss band following terrain curve
    ctx.fillStyle = nightBoost > 0.65 ? '#496e4b' : '#7ea564';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.moveTo(left, getScenePlateauSurfaceY(left));
    for (let x = left; x <= right; x += 18) {
      ctx.lineTo(x, getScenePlateauSurfaceY(x));
    }
    for (let x = right; x >= left; x -= 24) {
      ctx.lineTo(x, getScenePlateauSurfaceY(x) + 42 + Math.sin(x * 0.04) * 5);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Soft sunlit / glowing moss edge highlight
    ctx.strokeStyle = nightBoost > 0.65 ? 'rgba(136, 224, 174, 0.35)' : 'rgba(220, 240, 178, 0.52)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let x = left + 20; x <= right - 20; x += 18) {
      const y = getScenePlateauSurfaceY(x) + 4;
      if (x === left + 20) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Small surface rain puddle beside left waterfall
    ctx.fillStyle = 'rgba(128, 208, 224, 0.72)';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(376, getScenePlateauSurfaceY(376) + 12, 34, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Hand-drawn swaying grass tufts across plateau
    ctx.strokeStyle = nightBoost > 0.65 ? '#26382b' : '#3a4d32';
    ctx.lineWidth = 1.6;
    for (let x = 225; x <= 975; x += 38) {
      const baseY = getScenePlateauSurfaceY(x) + 2;
      const sway = Math.sin(timeSec * (2.2 + windFactor) + x * 0.04) * (2.5 + windFactor * 3.5);
      ctx.beginPath();
      ctx.moveTo(x, baseY);
      ctx.quadraticCurveTo(x - 4 + sway, baseY - 11, x - 7 + sway * 1.2, baseY - 16);
      ctx.moveTo(x + 4, baseY);
      ctx.quadraticCurveTo(x + 7 + sway, baseY - 9, x + 10 + sway * 1.1, baseY - 13);
      ctx.stroke();
    }
  }

  private drawUndergroundBasin(
    ctx: CanvasRenderingContext2D,
    waterLevel: number,
    timeSec: number,
    nightBoost: number,
  ): void {
    const left = SCENE_CX - SCENE_RADIUS;
    const right = SCENE_CX + SCENE_RADIUS;
    const waterY = getSceneBasinWaterSurfaceY(waterLevel);

    // Rich cutaway umber earth
    const soilGrad = ctx.createLinearGradient(SCENE_CX, 640, SCENE_CX, SCENE_BASIN_FLOOR_Y + 40);
    soilGrad.addColorStop(0, '#624732');
    soilGrad.addColorStop(0.42, '#4a3425');
    soilGrad.addColorStop(0.76, '#36261c');
    soilGrad.addColorStop(1, '#261a13');
    ctx.fillStyle = soilGrad;
    ctx.beginPath();
    ctx.moveTo(left, 645);
    ctx.lineTo(right, 645);
    ctx.lineTo(right, SCENE_BASIN_FLOOR_Y + 60);
    ctx.lineTo(left, SCENE_BASIN_FLOOR_Y + 60);
    ctx.closePath();
    ctx.fill();

    // Layered geological sedimentary soil strata ribbons
    const soilBands = [
      { y: 668, h: 24, color: 'rgba(136, 98, 66, 0.24)' },
      { y: 716, h: 30, color: 'rgba(92, 64, 46, 0.30)' },
      { y: 774, h: 36, color: 'rgba(30, 22, 18, 0.26)' },
      { y: 842, h: 42, color: 'rgba(20, 14, 12, 0.30)' },
    ];
    for (let i = 0; i < soilBands.length; i++) {
      const band = soilBands[i];
      ctx.fillStyle = band.color;
      ctx.beginPath();
      ctx.moveTo(left, band.y);
      ctx.bezierCurveTo(
        SCENE_CX - 220,
        band.y + (i % 2 === 0 ? 12 : -10),
        SCENE_CX + 220,
        band.y + (i % 2 === 0 ? -12 : 12),
        right,
        band.y + 4,
      );
      ctx.lineTo(right, band.y + band.h);
      ctx.bezierCurveTo(
        SCENE_CX + 210,
        band.y + band.h + (i % 2 === 0 ? -8 : 10),
        SCENE_CX - 210,
        band.y + band.h + (i % 2 === 0 ? 10 : -8),
        left,
        band.y + band.h,
      );
      ctx.closePath();
      ctx.fill();
    }

    // Small embedded earth pebbles & clay flecks along outer cutaway soil walls
    const pebbles = [
      { x: 204, y: 696, rx: 9, ry: 5 },
      { x: 222, y: 752, rx: 7, ry: 4 },
      { x: 262, y: 836, rx: 11, ry: 6 },
      { x: 988, y: 698, rx: 8, ry: 5 },
      { x: 966, y: 762, rx: 10, ry: 5 },
      { x: 924, y: 848, rx: 8, ry: 5 },
    ];
    ctx.fillStyle = 'rgba(130, 110, 92, 0.45)';
    ctx.strokeStyle = 'rgba(26, 18, 14, 0.55)';
    ctx.lineWidth = 1.1;
    for (const p of pebbles) {
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.rx, p.ry, 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Inner hollow cavern arch framing the root basin water pool
    const traceCavernArch = () => {
      ctx.beginPath();
      ctx.moveTo(235, 705);
      ctx.quadraticCurveTo(SCENE_CX, 672, 965, 705);
      ctx.quadraticCurveTo(955, 868, 780, 912);
      ctx.lineTo(420, 912);
      ctx.quadraticCurveTo(245, 868, 235, 705);
      ctx.closePath();
    };

    ctx.fillStyle = '#201e24';
    traceCavernArch();
    ctx.fill();

    // Clip dynamic water pool & glow cleanly inside cavern walls
    ctx.save();
    traceCavernArch();
    ctx.clip();

    // Dynamic subterranean glowing water pool
    const poolGrad = ctx.createLinearGradient(SCENE_CX, waterY, SCENE_CX, 918);
    poolGrad.addColorStop(0, 'rgba(138, 228, 230, 0.92)');
    poolGrad.addColorStop(0.45, 'rgba(72, 168, 178, 0.88)');
    poolGrad.addColorStop(1, 'rgba(28, 78, 96, 0.98)');
    ctx.fillStyle = poolGrad;
    ctx.beginPath();
    ctx.moveTo(220, waterY);
    for (let x = 220; x <= 980; x += 22) {
      ctx.lineTo(x, waterY + Math.sin(timeSec * 2.2 + x * 0.04) * 2.4);
    }
    ctx.lineTo(980, 926);
    ctx.lineTo(220, 926);
    ctx.closePath();
    ctx.fill();

    // Soft bioluminescent pool glow
    ctx.save();
    ctx.globalAlpha = 0.45 + nightBoost * 0.25;
    ctx.drawImage(this.glows.map.cyan, SCENE_CX - 220, waterY - 48, 440, 128);
    ctx.restore();

    // Water surface ink ripple line + secondary specular highlight glints
    ctx.strokeStyle = 'rgba(226, 254, 255, 0.72)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    for (let x = SCENE_BASIN_POOL_LEFT_X - 110; x <= SCENE_BASIN_POOL_RIGHT_X + 110; x += 20) {
      const y = waterY + Math.sin(timeSec * 2.2 + x * 0.04) * 2.4;
      if (x === SCENE_BASIN_POOL_LEFT_X - 110) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Delicate subsurface caustic specular ripples
    ctx.strokeStyle = 'rgba(218, 252, 255, 0.34)';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    for (let r = 0; r < 6; r++) {
      const rx = 385 + r * 82 + Math.sin(timeSec * 1.4 + r * 1.7) * 18;
      const ry = waterY + 14 + (r % 3) * 14;
      const span = 22 + (r % 2) * 16 + Math.sin(timeSec * 2.6 + r) * 6;
      ctx.beginPath();
      ctx.moveTo(rx - span * 0.5, ry);
      ctx.quadraticCurveTo(rx, ry + (r % 2 === 0 ? -3 : 3), rx + span * 0.5, ry);
      ctx.stroke();
    }

    ctx.restore(); // end cavern clip

    // Draw crisp outer cavern rim stroke on top of shoreline
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.0;
    traceCavernArch();
    ctx.stroke();

    // Hanging pale tree roots inside cavern
    ctx.strokeStyle = '#9c7c58';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    const rootAnchors = [315, 365, 480, 560, 675, 760, 845];
    rootAnchors.forEach((rx, idx) => {
      const len = 58 + (idx % 3) * 24;
      ctx.beginPath();
      ctx.moveTo(rx, 674);
      ctx.bezierCurveTo(rx - 18, 674 + len * 0.45, rx + 22, 674 + len * 0.72, rx - 8, 674 + len);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(rx - 4, 674 + len * 0.48);
      ctx.quadraticCurveTo(rx + 24, 674 + len * 0.65, rx + 30, 674 + len * 0.92);
      ctx.stroke();
    });

    // Bioluminescent mushroom clusters (cyan left, amber right)
    const drawMushrooms = (mx: number, my: number, color: string, sprite: HTMLCanvasElement) => {
      ctx.save();
      ctx.globalAlpha = 0.55 + nightBoost * 0.3;
      ctx.drawImage(sprite, mx - 48, my - 56, 96, 96);
      ctx.restore();
      const caps = [
        { dx: -16, dy: -18, r: 10 },
        { dx: 0, dy: -28, r: 14 },
        { dx: 18, dy: -14, r: 9 },
      ];
      for (const c of caps) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.0;
        ctx.fillStyle = '#e5dac2';
        ctx.fillRect(mx + c.dx - 3, my + c.dy, 6, Math.abs(c.dy));
        ctx.strokeRect(mx + c.dx - 3, my + c.dy, 6, Math.abs(c.dy));
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(mx + c.dx, my + c.dy, c.r, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    };
    drawMushrooms(342, 814, '#7be8ea', this.glows.map.cyan);
    drawMushrooms(846, 816, '#f6c768', this.glows.map.amber);

    // Floating cyan cavern spores
    for (let i = 0; i < 8; i++) {
      const sx = 460 + i * 42 + Math.sin(timeSec + i * 1.3) * 14;
      const sy = 735 + Math.cos(timeSec * 1.4 + i) * 18;
      ctx.drawImage(this.glows.map.cyan, sx - 10, sy - 10, 20, 20);
    }

    // Soil ink hatching details
    ctx.strokeStyle = 'rgba(26, 18, 14, 0.45)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 12; i++) {
      const hx = 220 + i * 68;
      const hy = 668 + (i % 3) * 10;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(hx + 24, hy + 8);
      ctx.stroke();
    }
  }

  private drawSpore(
    ctx: CanvasRenderingContext2D,
    sp: FloatingSpore,
    customSeeds: TerrariumState['customSeeds'],
    timeSec: number,
    nightBoost: number,
  ): void {
    const seed = getSeedById(sp.seedId, customSeeds);
    const bob = Math.sin(timeSec * 2.4 + sp.swayOffset) * 4;
    const x = sp.x;
    const y = sp.y + bob;
    const sprite = this.glows.map[seed.glow] ?? this.glows.map.cyan;

    ctx.save();
    ctx.globalAlpha = 0.58 + nightBoost * 0.28;
    ctx.drawImage(sprite, x - 34, y - 34, 68, 68);
    ctx.restore();

    // Jellyfish trailing filaments
    ctx.strokeStyle = 'rgba(226, 248, 250, 0.72)';
    ctx.lineWidth = 1.3;
    for (let t = -1; t <= 1; t++) {
      const sway = Math.sin(timeSec * 3.8 + sp.swayOffset + t) * 5;
      ctx.beginPath();
      ctx.moveTo(x + t * 5, y + 6);
      ctx.quadraticCurveTo(x + t * 7 + sway, y + 18, x + t * 4 - sway * 0.6, y + 30);
      ctx.stroke();
    }

    // Translucent bell cap
    ctx.fillStyle = seed.color;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(x, y + 4, 11, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Tiny luminous center
    ctx.fillStyle = '#fff9df';
    ctx.beginPath();
    ctx.arc(x, y + 1, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawStructure(
    ctx: CanvasRenderingContext2D,
    st: Structure,
    timeSec: number,
    nightBoost: number,
  ): void {
    const scale = 0.96 + (st.tier - 1) * 0.24;
    const integrityRatio = Math.max(0, Math.min(1, st.integrity / Math.max(1, st.maxIntegrity)));
    const pulse = 0.82 + Math.sin(st.pulsePhase + timeSec * 1.4) * 0.18;
    const zone = st.zone ?? getStructureZoneAt(st.x, st.y);
    const isUnderground = zone === 'basin_underground';
    const isMaster = st.tier >= 4;

    ctx.save();
    ctx.translate(st.x, st.y);
    ctx.globalAlpha = Math.max(0.45, 0.54 + integrityRatio * 0.46);

    // Aura glow sprite underneath structure
    const auraSprite =
      st.kind === 'moss_filter_tower'
        ? this.glows.map.moss
        : st.kind === 'rain_dome'
          ? this.glows.map.cyan
          : st.kind === 'acoustic_shrine'
            ? this.glows.map.amber
            : this.glows.map.rose;
    const auraSize = (isMaster ? 158 : 122) * scale * pulse;
    ctx.save();
    ctx.globalAlpha = ((isMaster ? 0.42 : 0.28) + nightBoost * 0.22) * integrityRatio;
    ctx.drawImage(auraSprite, -auraSize * 0.5, -auraSize * 0.65, auraSize, auraSize);
    ctx.restore();

    // Subtle organic stone/root anchor cushion for cliffside & underground structures
    if (isUnderground) {
      ctx.fillStyle = 'rgba(42, 32, 26, 0.78)';
      ctx.strokeStyle = 'rgba(130, 224, 232, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 4, 30 * scale, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Tier 4 Master harmonic outer halo ring
    if (isMaster) {
      ctx.save();
      ctx.strokeStyle = `rgba(246, 214, 128, ${0.42 + Math.sin(timeSec * 2.5 + st.pulsePhase) * 0.16})`;
      ctx.lineWidth = 2.0;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(0, -32 * scale, 44 * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    ctx.scale(scale, scale);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';

    if (st.kind === 'moss_filter_tower') {
      // Spiral wooden & moss air-filter tower emitting purifying curls
      ctx.fillStyle = '#8b6f50';
      ctx.beginPath();
      ctx.moveTo(-22, 2);
      ctx.quadraticCurveTo(-18, -38, -8, -74);
      ctx.lineTo(8, -74);
      ctx.quadraticCurveTo(18, -38, 22, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Moss spiral wrap
      ctx.strokeStyle = '#6da15d';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-14, -10);
      ctx.quadraticCurveTo(12, -26, -10, -44);
      ctx.quadraticCurveTo(10, -58, 4, -70);
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Doorway
      ctx.fillStyle = '#261f1a';
      ctx.beginPath();
      ctx.arc(0, -1, 7, Math.PI, 0);
      ctx.fill();

      // Rising clean air swirl
      ctx.strokeStyle = 'rgba(218, 250, 232, 0.72)';
      ctx.lineWidth = 1.8;
      const sway = Math.sin(timeSec * 2 + st.pulsePhase) * 6;
      ctx.beginPath();
      ctx.moveTo(0, -76);
      ctx.bezierCurveTo(-12 + sway, -96, 14 - sway, -110, sway, -124);
      ctx.stroke();
    } else if (st.kind === 'rain_dome') {
      // Translucent glass dome collector sheltering blooming herbs
      ctx.fillStyle = 'rgba(182, 236, 246, 0.34)';
      ctx.beginPath();
      ctx.arc(0, 2, 34, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner glowing botanical sprouts
      ctx.strokeStyle = '#649e58';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -18);
      ctx.moveTo(-10, 0);
      ctx.lineTo(-14, -14);
      ctx.moveTo(10, 0);
      ctx.lineTo(14, -12);
      ctx.stroke();
      ctx.fillStyle = '#fce89e';
      ctx.beginPath();
      ctx.arc(0, -20, 4, 0, Math.PI * 2);
      ctx.arc(-14, -15, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (st.kind === 'acoustic_shrine') {
      // Hand-drawn wooden chime pavilion emitting concentric acoustic rings
      ctx.fillStyle = '#9c7852';
      ctx.fillRect(-24, -4, 48, 8);
      ctx.strokeRect(-24, -4, 48, 8);
      ctx.fillRect(-18, -46, 5, 42);
      ctx.fillRect(13, -46, 5, 42);
      ctx.strokeRect(-18, -46, 5, 42);
      ctx.strokeRect(13, -46, 5, 42);

      // Curved shingle roof
      ctx.fillStyle = '#75563b';
      ctx.beginPath();
      ctx.moveTo(-32, -42);
      ctx.quadraticCurveTo(0, -68, 32, -42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Hanging glowing chime orb
      ctx.fillStyle = '#f6d680';
      ctx.beginPath();
      ctx.arc(0, -24, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Subtle harmonic pulse ring
      const ringR = 26 + ((timeSec * 22 + st.pulsePhase * 12) % 42);
      ctx.strokeStyle = `rgba(246, 214, 128, ${Math.max(0, 0.45 - ringR / 100)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, -24, ringR, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Elevated Perch / Wind Arch
      ctx.strokeStyle = INK;
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 2, 28, Math.PI, 0);
      ctx.stroke();
      ctx.strokeStyle = '#b4a5d6';
      ctx.lineWidth = 4.6;
      ctx.stroke();
      // Perch seat at apex
      ctx.fillStyle = '#8b7e6d';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.fillRect(-16, -32, 32, 7);
      ctx.strokeRect(-16, -32, 32, 7);
    }

    // Tier stars badge above landmark
    if (st.tier > 1) {
      ctx.fillStyle = '#f6d178';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.1;
      for (let t = 0; t < st.tier; t++) {
        const bx = (t - (st.tier - 1) * 0.5) * 11;
        ctx.beginPath();
        ctx.arc(bx, -84 + (st.kind === 'rain_dome' ? 38 : 0), 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore();

    // Subtle integrity indicator bar when wearing down
    if (integrityRatio < 0.72) {
      const bw = 38;
      ctx.fillStyle = 'rgba(20, 24, 34, 0.7)';
      ctx.fillRect(st.x - bw * 0.5, st.y + 8, bw, 4);
      ctx.fillStyle = integrityRatio < 0.35 ? '#e07a7a' : '#e6c576';
      ctx.fillRect(st.x - bw * 0.5, st.y + 8, bw * integrityRatio, 4);
    }
  }

  private drawRainOverlay(
    ctx: CanvasRenderingContext2D,
    rainNorm: number,
    windFactor: number,
  ): void {
    ctx.save();
    ctx.beginPath();
    ctx.rect(
      SCENE_CX - SCENE_RADIUS,
      SCENE_CY - SCENE_RADIUS,
      SCENE_RADIUS * 2,
      638 - (SCENE_CY - SCENE_RADIUS),
    );
    ctx.clip();

    const count = Math.floor(24 + rainNorm * (this.rainDrops.length - 24));
    ctx.strokeStyle = 'rgba(218, 244, 255, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    const dx = 4 + windFactor * 9;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const d = this.rainDrops[i];
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x + dx, d.y + d.len);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawPm25HazeOverlay(
    ctx: CanvasRenderingContext2D,
    pm25Norm: number,
    timeSec: number,
  ): void {
    ctx.fillStyle = `rgba(176, 134, 78, ${Math.min(0.42, pm25Norm * 0.38)})`;
    ctx.fillRect(SCENE_CX - SCENE_RADIUS, SCENE_CY - SCENE_RADIUS, SCENE_RADIUS * 2, SCENE_RADIUS * 2);

    const count = Math.floor(16 + pm25Norm * (this.dustMotes.length - 16));
    ctx.fillStyle = `rgba(212, 174, 114, ${Math.min(0.55, 0.18 + pm25Norm * 0.42)})`;
    for (let i = 0; i < count; i++) {
      const m = this.dustMotes[i];
      const my = m.y + Math.sin(timeSec * 0.8 + m.phase) * 12;
      ctx.beginPath();
      ctx.arc(m.x, my, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawGlassCanopyOverlay(
    ctx: CanvasRenderingContext2D,
    nightBoost: number,
  ): void {
    // Architectural meridian ribs echoing a Victorian botanical bio-dome
    ctx.strokeStyle = nightBoost > 0.65 ? 'rgba(190, 224, 240, 0.24)' : 'rgba(244, 240, 228, 0.32)';
    ctx.lineWidth = 2.0;

    const ribs = [-250, -120, 120, 250];
    for (const rx of ribs) {
      ctx.beginPath();
      ctx.moveTo(SCENE_CX, SCENE_CY - SCENE_RADIUS);
      ctx.quadraticCurveTo(SCENE_CX + rx * 1.45, SCENE_CY - 220, SCENE_CX + rx * 1.68, SCENE_CY - 12);
      ctx.stroke();
    }

    // Horizontal latitude rib
    ctx.beginPath();
    ctx.moveTo(SCENE_CX - SCENE_RADIUS + 40, 232);
    ctx.quadraticCurveTo(SCENE_CX, 286, SCENE_CX + SCENE_RADIUS - 40, 232);
    ctx.stroke();

    // Soft glass curved highlight arc
    ctx.strokeStyle = 'rgba(244, 252, 255, 0.22)';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(SCENE_CX, SCENE_CY, SCENE_RADIUS - 26, Math.PI * 1.12, Math.PI * 1.46);
    ctx.stroke();
  }

  private drawThoughtBubbles(
    ctx: CanvasRenderingContext2D,
    viewportW: number,
    viewportH: number,
    camera: CameraState,
    state: TerrariumState,
    weather: WeatherData,
    selectedBotId: string | null,
    timeSec: number,
  ): void {
    const bubbles = selectVisibleThoughtBubbles(state.bots, selectedBotId, timeSec, {
      weather,
      customSeeds: state.customSeeds,
      simTimeSec: timeSec,
    });
    if (bubbles.length === 0) return;

    const zoom = Math.max(0.25, camera.zoom);
    const invZoom = 1 / zoom;
    const screenHalfW = viewportW * 0.5;
    const screenHalfH = viewportH * 0.5;
    const viewMinX = camera.x - (screenHalfW - 14) * invZoom;
    const viewMaxX = camera.x + (screenHalfW - 14) * invZoom;
    const viewMinY = camera.y - (screenHalfH - 72) * invZoom;
    const viewMaxY = camera.y + (screenHalfH - 86) * invZoom;

    ctx.save();
    ctx.font = '600 15px "Noto Sans Thai", "Sarabun", "Thonburi", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const placedRects: Array<{ x: number; y: number; w: number; h: number }> = [];

    for (const bubble of bubbles) {
      const bot = state.bots.find((b) => b.id === bubble.botId);
      if (!bot) continue;

      const text = bubble.text;
      const metrics = ctx.measureText(text);
      const padX = 15;
      const pillW = Math.max(82, Math.min(290, metrics.width + padX * 2));
      const pillH = 34;
      const halfW = pillW * 0.5;
      const halfH = pillH * 0.5;
      const radius = 17;

      // Stronger vertical offset above creature head & antennae for crystal readability
      const morphScale = deriveMorphology(bot).scale;
      const bob = Math.sin(timeSec * 2.2 + bot.walkPhase * 0.25) * 2.8;
      let cx = bot.x;
      let cy = bot.y - morphScale * 1.45 - 46 + bob;

      // Avoid colliding with previously placed thought bubble
      for (const prev of placedRects) {
        const overlapX = Math.abs(cx - (prev.x + prev.w * 0.5)) < (pillW + prev.w) * 0.5 + 10;
        const overlapY = Math.abs(cy - (prev.y + prev.h * 0.5)) < (pillH + prev.h) * 0.5 + 10;
        if (overlapX && overlapY) {
          cy = prev.y - halfH - 12;
        }
      }

      // Clamp within viewport edges (leaves room for top HUD & bottom dock)
      cx = Math.max(viewMinX + halfW, Math.min(viewMaxX - halfW, cx));
      cy = Math.max(viewMinY + halfH, Math.min(viewMaxY - halfH, cy));

      // Clamp within circular glass dome boundary
      const maxDomeDist = DOME_RADIUS - Math.max(halfW * 0.68, halfH + 18);
      const dx = cx - DOME_CX;
      const dy = cy - DOME_CY;
      const dist = Math.hypot(dx, dy);
      if (dist > maxDomeDist && dist > 0.001) {
        cx = DOME_CX + (dx / dist) * maxDomeDist;
        cy = DOME_CY + (dy / dist) * maxDomeDist;
      }

      const x = cx - halfW;
      const y = cy - halfH;
      placedRects.push({ x, y, w: pillW, h: pillH });

      ctx.save();
      ctx.globalAlpha = Math.max(0.88, bubble.alpha);

      // Hand-drawn tiny thought dots connecting pill to bot head
      const dotStartX = bot.x + Math.max(-halfW + 14, Math.min(halfW - 14, cx - bot.x)) * -0.25;
      const dot1X = (cx + dotStartX) * 0.5;
      const dot1Y = cy + halfH + 7;
      const dot2X = bot.x + (cx - bot.x) * 0.28;
      const dot2Y = Math.min(bot.y - morphScale * 0.95, dot1Y + 9);

      const fillTone = bubble.isSelected
        ? 'rgba(20, 30, 42, 0.94)'
        : 'rgba(22, 32, 44, 0.89)';
      const borderTone = bubble.isSelected
        ? '#f6d178'
        : 'rgba(242, 232, 208, 0.72)';

      ctx.fillStyle = fillTone;
      ctx.strokeStyle = borderTone;
      ctx.lineWidth = bubble.isSelected ? 1.8 : 1.35;

      ctx.beginPath();
      ctx.arc(dot2X, dot2Y, 3.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(dot1X, dot1Y, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // High-contrast ink-framed bubble pill
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.lineTo(x + pillW - radius, y);
      ctx.quadraticCurveTo(x + pillW, y, x + pillW, y + radius);
      ctx.lineTo(x + pillW, y + pillH - radius);
      ctx.quadraticCurveTo(x + pillW, y + pillH, x + pillW - radius, y + pillH);
      ctx.lineTo(x + radius, y + pillH);
      ctx.quadraticCurveTo(x, y + pillH, x, y + pillH - radius);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.closePath();

      ctx.fillStyle = fillTone;
      ctx.fill();

      ctx.strokeStyle = borderTone;
      ctx.lineWidth = bubble.isSelected ? 2.1 : 1.45;
      ctx.stroke();

      // Subtle warm highlight underline on selected bubble
      if (bubble.isSelected) {
        ctx.strokeStyle = 'rgba(246, 209, 120, 0.45)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x + radius, y + pillH - 2.8);
        ctx.lineTo(x + pillW - radius, y + pillH - 2.8);
        ctx.stroke();
      }

      // Crisp warm-cream Thai text for maximum contrast over glowing wings/antennae
      ctx.fillStyle = '#fff8e7';
      ctx.fillText(text, cx, cy + 0.5, pillW - 18);

      ctx.restore();
    }

    ctx.restore();
  }
}
