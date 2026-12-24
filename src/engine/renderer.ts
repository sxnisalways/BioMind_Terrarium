import { getSeedById } from '../data/starterSeeds';
import {
  BASIN_FLOOR_Y,
  BASIN_POOL_LEFT_X,
  BASIN_POOL_RIGHT_X,
  DOME_CX,
  DOME_CY,
  DOME_RADIUS,
  LEFT_LEDGE_MAX_X,
  LEFT_LEDGE_MIN_X,
  RIGHT_LEDGE_MIN_X,
  WATERFALL_LEFT_X,
  WATERFALL_RIGHT_X,
  getBasinWaterSurfaceY,
  getPlateauSurfaceY,
} from './ecoZones';
import { deriveMorphology, drawCreature, type GlowSpriteMap } from './morphology';
import type {
  CameraState,
  FloatingSpore,
  Structure,
  TerrariumState,
  WeatherData,
} from './types';

const INK = '#232026';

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

export class TerrariumRenderer {
  private glows: GlowSpriteCache;
  private rainDrops: RainDrop[] = [];
  private dustMotes: DustMote[] = [];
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
        x: DOME_CX + (Math.random() - 0.5) * DOME_RADIUS * 1.9,
        y: DOME_CY + (Math.random() - 0.5) * DOME_RADIUS * 1.4,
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

    // Advance rain & particulate animation
    for (const drop of this.rainDrops) {
      drop.y += drop.speed * (0.7 + rainNorm * 0.8) * dt;
      drop.x += (weather.windSpeedKmh * 3.8 + 42) * dt;
      if (drop.y > DOME_CY + DOME_RADIUS - 30) {
        drop.y = DOME_CY - DOME_RADIUS + Math.random() * 45;
        drop.x = DOME_CX + (Math.random() - 0.5) * DOME_RADIUS * 1.9;
      }
    }
    for (const mote of this.dustMotes) {
      mote.x += mote.speedX * (0.4 + windFactor * 0.4) * dt;
      if (mote.x > DOME_CX + DOME_RADIUS - 20) {
        mote.x = DOME_CX - DOME_RADIUS + 20;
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
    ctx.ellipse(DOME_CX, DOME_CY + DOME_RADIUS - 14, DOME_RADIUS * 0.62, 34, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft outer paper aura around glass rim
    ctx.fillStyle = isNight ? 'rgba(218, 232, 245, 0.08)' : 'rgba(237, 224, 200, 0.22)';
    ctx.beginPath();
    ctx.arc(DOME_CX, DOME_CY, DOME_RADIUS + 12, 0, Math.PI * 2);
    ctx.fill();

    // Clip everything inside the circular cross-section glass bio-dome
    ctx.save();
    ctx.beginPath();
    ctx.arc(DOME_CX, DOME_CY, DOME_RADIUS, 0, Math.PI * 2);
    ctx.clip();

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

    // 7. Synergy Structures (Tier 1 -> Tier 2 -> Tier 3 Landmark)
    for (const st of state.structures) {
      this.drawStructure(ctx, st, timeSec, nightBoost);
    }

    // 8. Elemental Nutrient Droplets
    for (const n of state.nutrients) {
      const pulse = 0.8 + Math.sin(timeSec * 3.5 + n.ageSec) * 0.2;
      ctx.drawImage(this.glows.map.moss, n.x - 14 * pulse, n.y - 14 * pulse, 28 * pulse, 28 * pulse);
      ctx.fillStyle = '#c8f5b8';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(n.x, n.y, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 9. Floating Jellyfish-like Knowledge Seed Spores
    for (const sp of state.spores) {
      this.drawSpore(ctx, sp, timeSec, nightBoost);
    }

    // 10. Creatures (Y-sorted so lower foreground creatures overlap cleanly)
    const sortedBots = [...state.bots].sort((a, b) => a.y - b.y);
    for (const bot of sortedBots) {
      const morph = deriveMorphology(bot);
      drawCreature(ctx, bot, morph, timeSec, this.glows.map, bot.id === selectedBotId, nightBoost);
    }

    // 11. Weather Particle Overlays (Diagonal Rain & PM2.5 Particulate Smog Haze)
    if (rainNorm > 0.04) {
      this.drawRainOverlay(ctx, rainNorm, windFactor);
    }
    if (pm25Norm > 0.14) {
      this.drawPm25HazeOverlay(ctx, pm25Norm, timeSec);
    }

    // 12. Curved Glass Canopy Ribs & Specular Sheen
    this.drawGlassCanopyOverlay(ctx, nightBoost);

    ctx.restore(); // end dome clip

    // 13. Outer Hand-Drawn Ink Glass Rim (2-pass organic stroke)
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.arc(DOME_CX, DOME_CY, DOME_RADIUS, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = isNight ? 'rgba(196, 224, 245, 0.42)' : 'rgba(244, 240, 228, 0.65)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(DOME_CX, DOME_CY, DOME_RADIUS - 3.5, 0, Math.PI * 2);
    ctx.stroke();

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
    const left = DOME_CX - DOME_RADIUS;
    const top = DOME_CY - DOME_RADIUS;
    const grad = ctx.createLinearGradient(DOME_CX, top, DOME_CX, 635);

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
    ctx.fillRect(left, top, DOME_RADIUS * 2, DOME_RADIUS * 2);

    // Golden orbital arc for Sun & Crescent Moon
    ctx.save();
    ctx.strokeStyle = 'rgba(246, 206, 120, 0.56)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([8, 7]);
    ctx.beginPath();
    ctx.moveTo(DOME_CX - 255, 222);
    ctx.quadraticCurveTo(DOME_CX, 82, DOME_CX + 255, 222);
    ctx.stroke();
    ctx.setLineDash([]);

    // Arrowhead ends on orbital arc
    const drawOrb = (t: number, isSun: boolean) => {
      const omt = 1 - t;
      const x = omt * omt * (DOME_CX - 255) + 2 * omt * t * DOME_CX + t * t * (DOME_CX + 255);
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
      const cx = DOME_CX - 340 + (((timeSec * (8 + i * 2) + i * 165) % 680));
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
    ctx.moveTo(DOME_CX - DOME_RADIUS, 635);
    ctx.quadraticCurveTo(DOME_CX - 220, 470, DOME_CX - 40, 555);
    ctx.quadraticCurveTo(DOME_CX + 135, 488, DOME_CX + DOME_RADIUS, 595);
    ctx.lineTo(DOME_CX + DOME_RADIUS, 665);
    ctx.lineTo(DOME_CX - DOME_RADIUS, 665);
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
    // Waterfalls cascading behind plateau edges
    const drawWaterfall = (wx: number, topY: number, bottomY: number) => {
      const wWidth = 22 + rainNorm * 14;
      const wGrad = ctx.createLinearGradient(wx, topY, wx, bottomY);
      wGrad.addColorStop(0, 'rgba(190, 238, 246, 0.85)');
      wGrad.addColorStop(0.55, 'rgba(128, 204, 224, 0.78)');
      wGrad.addColorStop(1, 'rgba(220, 250, 255, 0.92)');
      ctx.fillStyle = wGrad;
      ctx.beginPath();
      ctx.rect(wx - wWidth * 0.5, topY, wWidth, bottomY - topY);
      ctx.fill();

      // Animated falling streaks
      ctx.strokeStyle = 'rgba(246, 254, 255, 0.75)';
      ctx.lineWidth = 2.0;
      for (let s = 0; s < 3; s++) {
        const sx = wx - wWidth * 0.3 + s * (wWidth * 0.3);
        const offset = ((timeSec * 140 + s * 47) % (bottomY - topY));
        ctx.beginPath();
        ctx.moveTo(sx, topY + offset);
        ctx.lineTo(sx, Math.min(bottomY, topY + offset + 32));
        ctx.stroke();
      }
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(wx - wWidth * 0.5, topY, wWidth, bottomY - topY);

      // Splash mist sprite at bottom
      ctx.drawImage(this.glows.map.cyan, wx - 36, bottomY - 26, 72, 48);
    };

    drawWaterfall(WATERFALL_LEFT_X, 412, getPlateauSurfaceY(WATERFALL_LEFT_X) + 6);
    drawWaterfall(WATERFALL_RIGHT_X, 412, getPlateauSurfaceY(WATERFALL_RIGHT_X) + 6);

    // Left Cliff Ledge (organic terraced stone silhouette)
    ctx.fillStyle = nightBoost > 0.65 ? '#554d48' : '#807466';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(135, 392);
    ctx.quadraticCurveTo(255, 386, LEFT_LEDGE_MAX_X, 410);
    ctx.lineTo(LEFT_LEDGE_MAX_X - 10, 444);
    ctx.lineTo(LEFT_LEDGE_MAX_X - 28, 488);
    ctx.lineTo(404, 540);
    ctx.lineTo(392, 608);
    ctx.lineTo(312, 626);
    ctx.lineTo(135, 626);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Soft rock strata shadow on left cliff
    ctx.fillStyle = 'rgba(35, 32, 38, 0.16)';
    ctx.beginPath();
    ctx.moveTo(140, 470);
    ctx.quadraticCurveTo(280, 456, LEFT_LEDGE_MAX_X - 22, 486);
    ctx.lineTo(404, 540);
    ctx.lineTo(392, 610);
    ctx.lineTo(140, 622);
    ctx.closePath();
    ctx.fill();

    // Mossy cap on left ledge
    ctx.fillStyle = nightBoost > 0.65 ? '#486c48' : '#789e64';
    ctx.beginPath();
    ctx.moveTo(135, 392);
    ctx.quadraticCurveTo(265, 378, LEFT_LEDGE_MAX_X + 4, 410);
    ctx.lineTo(LEFT_LEDGE_MAX_X - 12, 424);
    ctx.quadraticCurveTo(260, 405, 135, 416);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Sketchy stone staircase carved up the left cliff
    for (let i = 0; i < 6; i++) {
      const sx = 242 + i * 23;
      const sy = 446 + i * 26;
      ctx.fillStyle = '#9f9280';
      ctx.fillRect(sx, sy, 34, 18);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(sx, sy, 34, 18);
    }

    // Right Cliff Ledge (organic terraced stone silhouette)
    ctx.fillStyle = nightBoost > 0.65 ? '#524a45' : '#7c7063';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(1065, 392);
    ctx.quadraticCurveTo(940, 384, RIGHT_LEDGE_MIN_X, 412);
    ctx.lineTo(RIGHT_LEDGE_MIN_X + 8, 452);
    ctx.lineTo(RIGHT_LEDGE_MIN_X + 26, 496);
    ctx.lineTo(806, 548);
    ctx.lineTo(816, 608);
    ctx.lineTo(895, 626);
    ctx.lineTo(1065, 626);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Soft rock strata shadow on right cliff
    ctx.fillStyle = 'rgba(35, 32, 38, 0.16)';
    ctx.beginPath();
    ctx.moveTo(1060, 476);
    ctx.quadraticCurveTo(920, 460, RIGHT_LEDGE_MIN_X + 24, 494);
    ctx.lineTo(806, 548);
    ctx.lineTo(816, 610);
    ctx.lineTo(1060, 622);
    ctx.closePath();
    ctx.fill();

    // Mossy cap on right ledge
    ctx.fillStyle = nightBoost > 0.65 ? '#486c48' : '#789e64';
    ctx.beginPath();
    ctx.moveTo(1065, 392);
    ctx.quadraticCurveTo(935, 376, RIGHT_LEDGE_MIN_X - 4, 412);
    ctx.lineTo(RIGHT_LEDGE_MIN_X + 14, 426);
    ctx.quadraticCurveTo(940, 402, 1065, 418);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Ink cliff hatching lines for sketchbook character
    ctx.strokeStyle = 'rgba(35, 32, 38, 0.34)';
    ctx.lineWidth = 1.2;
    for (let h = 0; h < 6; h++) {
      ctx.beginPath();
      ctx.moveTo(LEFT_LEDGE_MIN_X + 35 + h * 26, 430);
      ctx.lineTo(LEFT_LEDGE_MIN_X + 26 + h * 26, 476);
      ctx.moveTo(RIGHT_LEDGE_MIN_X + 35 + h * 26, 434);
      ctx.lineTo(RIGHT_LEDGE_MIN_X + 44 + h * 26, 480);
      ctx.stroke();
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
    const left = DOME_CX - DOME_RADIUS;
    const right = DOME_CX + DOME_RADIUS;

    // Thick lush moss band following terrain curve
    ctx.fillStyle = nightBoost > 0.65 ? '#496e4b' : '#7ea564';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.moveTo(left, getPlateauSurfaceY(left));
    for (let x = left; x <= right; x += 18) {
      ctx.lineTo(x, getPlateauSurfaceY(x));
    }
    for (let x = right; x >= left; x -= 24) {
      ctx.lineTo(x, getPlateauSurfaceY(x) + 42 + Math.sin(x * 0.04) * 5);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Soft sunlit / glowing moss edge highlight
    ctx.strokeStyle = nightBoost > 0.65 ? 'rgba(136, 224, 174, 0.35)' : 'rgba(220, 240, 178, 0.52)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let x = left + 20; x <= right - 20; x += 18) {
      const y = getPlateauSurfaceY(x) + 4;
      if (x === left + 20) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Small surface rain puddle beside left waterfall
    ctx.fillStyle = 'rgba(128, 208, 224, 0.72)';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(376, getPlateauSurfaceY(376) + 12, 34, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Hand-drawn swaying grass tufts across plateau
    ctx.strokeStyle = nightBoost > 0.65 ? '#26382b' : '#3a4d32';
    ctx.lineWidth = 1.6;
    for (let x = 225; x <= 975; x += 38) {
      const baseY = getPlateauSurfaceY(x) + 2;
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
    const left = DOME_CX - DOME_RADIUS;
    const right = DOME_CX + DOME_RADIUS;
    const waterY = getBasinWaterSurfaceY(waterLevel);

    // Rich cutaway umber earth
    const soilGrad = ctx.createLinearGradient(DOME_CX, 640, DOME_CX, BASIN_FLOOR_Y + 40);
    soilGrad.addColorStop(0, '#5a412e');
    soilGrad.addColorStop(0.55, '#422e21');
    soilGrad.addColorStop(1, '#2b1e16');
    ctx.fillStyle = soilGrad;
    ctx.beginPath();
    ctx.moveTo(left, 645);
    ctx.lineTo(right, 645);
    ctx.lineTo(right, BASIN_FLOOR_Y + 60);
    ctx.lineTo(left, BASIN_FLOOR_Y + 60);
    ctx.closePath();
    ctx.fill();

    // Inner hollow cavern arch framing the root basin water pool
    const traceCavernArch = () => {
      ctx.beginPath();
      ctx.moveTo(235, 705);
      ctx.quadraticCurveTo(DOME_CX, 672, 965, 705);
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
    const poolGrad = ctx.createLinearGradient(DOME_CX, waterY, DOME_CX, 918);
    poolGrad.addColorStop(0, 'rgba(132, 224, 226, 0.90)');
    poolGrad.addColorStop(0.45, 'rgba(72, 168, 178, 0.88)');
    poolGrad.addColorStop(1, 'rgba(32, 86, 102, 0.98)');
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
    ctx.drawImage(this.glows.map.cyan, DOME_CX - 220, waterY - 48, 440, 128);
    ctx.restore();

    // Water surface ink ripple line
    ctx.strokeStyle = 'rgba(220, 252, 255, 0.65)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    for (let x = BASIN_POOL_LEFT_X - 110; x <= BASIN_POOL_RIGHT_X + 110; x += 20) {
      const y = waterY + Math.sin(timeSec * 2.2 + x * 0.04) * 2.4;
      if (x === BASIN_POOL_LEFT_X - 110) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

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
    timeSec: number,
    nightBoost: number,
  ): void {
    const seed = getSeedById(sp.seedId);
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
    const scale = 0.92 + (st.tier - 1) * 0.26;
    const integrityRatio = Math.max(0, Math.min(1, st.integrity / Math.max(1, st.maxIntegrity)));
    const pulse = 0.82 + Math.sin(st.pulsePhase + timeSec * 1.4) * 0.18;

    ctx.save();
    ctx.translate(st.x, st.y);
    ctx.globalAlpha = Math.max(0.42, 0.52 + integrityRatio * 0.48);

    // Aura glow sprite underneath structure
    const auraSprite =
      st.kind === 'moss_filter_tower'
        ? this.glows.map.moss
        : st.kind === 'rain_dome'
          ? this.glows.map.cyan
          : st.kind === 'acoustic_shrine'
            ? this.glows.map.amber
            : this.glows.map.rose;
    const auraSize = 118 * scale * pulse;
    ctx.save();
    ctx.globalAlpha = (0.28 + nightBoost * 0.22) * integrityRatio;
    ctx.drawImage(auraSprite, -auraSize * 0.5, -auraSize * 0.65, auraSize, auraSize);
    ctx.restore();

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
      DOME_CX - DOME_RADIUS,
      DOME_CY - DOME_RADIUS,
      DOME_RADIUS * 2,
      638 - (DOME_CY - DOME_RADIUS),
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
    ctx.fillRect(DOME_CX - DOME_RADIUS, DOME_CY - DOME_RADIUS, DOME_RADIUS * 2, DOME_RADIUS * 2);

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
      ctx.moveTo(DOME_CX, DOME_CY - DOME_RADIUS);
      ctx.quadraticCurveTo(DOME_CX + rx * 1.45, DOME_CY - 220, DOME_CX + rx * 1.68, DOME_CY - 12);
      ctx.stroke();
    }

    // Horizontal latitude rib
    ctx.beginPath();
    ctx.moveTo(DOME_CX - DOME_RADIUS + 40, 232);
    ctx.quadraticCurveTo(DOME_CX, 286, DOME_CX + DOME_RADIUS - 40, 232);
    ctx.stroke();

    // Soft glass curved highlight arc
    ctx.strokeStyle = 'rgba(244, 252, 255, 0.22)';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(DOME_CX, DOME_CY, DOME_RADIUS - 26, Math.PI * 1.12, Math.PI * 1.46);
    ctx.stroke();
  }
}
