import type { Bot, MorphologyProfile } from './types';

export interface GlowSpriteMap {
  amber: HTMLCanvasElement;
  cyan: HTMLCanvasElement;
  moss: HTMLCanvasElement;
  sun: HTMLCanvasElement;
  moon: HTMLCanvasElement;
  spore: HTMLCanvasElement;
  rose: HTMLCanvasElement;
}

const INK = '#232026';

export function deriveMorphology(bot: Bot): MorphologyProfile {
  const g = bot.genome.morphology;
  const exp = bot.experience;

  const limbScore = Math.min(1, g.limbPotential + exp.movementAccum * 0.25);
  const antScore = Math.min(1, g.antennaePotential + exp.pm25Adapted * 0.35 + exp.curiosityScore * 0.2);
  const mossCap = Math.min(1, g.mossCapPotential + exp.pm25Adapted * 0.4);
  const acousticFins = Math.min(1, g.acousticFinPotential + exp.soundExposed * 0.45);
  const pincers = Math.min(1, g.pincerPotential + exp.buildExperience * 0.4);

  const limbCount: 0 | 1 | 2 | 3 | 4 =
    limbScore < 0.22 ? 0 : limbScore < 0.38 ? 1 : limbScore < 0.56 ? 2 : limbScore < 0.74 ? 3 : 4;
  const antennaeCount: 0 | 1 | 2 = antScore < 0.22 ? 0 : antScore < 0.5 ? 1 : 2;

  const lifeRatio = Math.max(0.25, Math.min(1.15, bot.energy / Math.max(1, bot.maxEnergy) + 0.15));
  const scale = (14.5 + g.bodyScale * 8.5) * (0.9 + lifeRatio * 0.16);
  const hue = 148 + g.hueShift * 72 + mossCap * 26 - acousticFins * 18;

  const meanHidden = Math.max(0.05, Math.min(1, bot.lastActivation.meanHiddenAbs || 0.25));
  const coreLuminosity = Math.max(0.28, Math.min(1, g.biolumPotential * 0.45 + meanHidden * 0.72));
  const corePulseHz = 0.9 + meanHidden * 2.4;

  const activeSkills: string[] = [];
  if (limbCount >= 2) activeSkills.push(`${limbCount}x Spring Limbs`);
  if (antennaeCount >= 1) activeSkills.push(`${antennaeCount}x Whisker Sensors`);
  if (mossCap >= 0.28) activeSkills.push('Moss Filtration Cap');
  if (acousticFins >= 0.28) activeSkills.push('Acoustic Ripple Fins');
  if (pincers >= 0.28) activeSkills.push('Builder Pincers');
  if (activeSkills.length === 0) activeSkills.push('Oval Prototype');

  return {
    scale,
    hue,
    limbCount,
    antennaeCount,
    mossCap,
    acousticFins,
    pincers,
    coreLuminosity,
    corePulseHz,
    activeSkills,
  };
}

function drawOvalBodyPath(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  wobble: number,
): void {
  ctx.beginPath();
  ctx.moveTo(-rx, 2);
  ctx.bezierCurveTo(-rx * 1.03, -ry * 1.06 + wobble, rx * 1.03, -ry * 1.06 - wobble, rx, 2);
  ctx.bezierCurveTo(rx * 0.96, ry * 0.92, -rx * 0.96, ry * 0.92, -rx, 2);
  ctx.closePath();
}

export function drawCreature(
  ctx: CanvasRenderingContext2D,
  bot: Bot,
  morph: MorphologyProfile,
  timeSec: number,
  glows: GlowSpriteMap,
  isSelected: boolean,
  nightBoost = 0,
): void {
  const rx = morph.scale * 1.08;
  const ry = morph.scale * 0.86;
  const wobble = Math.sin(timeSec * 3.1 + bot.walkPhase * 0.3) * 0.8;
  const pulse = 0.72 + Math.sin(timeSec * morph.corePulseHz * Math.PI * 2 + bot.walkPhase) * 0.28;
  const glowIntensity = Math.min(1, morph.coreLuminosity * pulse + nightBoost * 0.28);

  ctx.save();
  ctx.translate(bot.x, bot.y);

  // Ground contact shadow wash (pure alpha oval, no blur filters)
  ctx.fillStyle = 'rgba(35, 32, 38, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, ry + 6, rx * 0.86, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Pre-rendered radial glow halo underneath creature
  const haloSize = rx * (4.1 + nightBoost * 1.4);
  ctx.save();
  ctx.globalAlpha = Math.min(0.85, 0.26 + glowIntensity * 0.45);
  const haloSprite = morph.acousticFins > 0.35 ? glows.cyan : morph.mossCap > 0.35 ? glows.moss : glows.amber;
  ctx.drawImage(haloSprite, -haloSize * 0.5, -haloSize * 0.5, haloSize, haloSize);
  ctx.restore();

  // Selection ring in X-ray focus
  if (isSelected) {
    ctx.strokeStyle = '#f6d178';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, rx * 1.52 + Math.sin(timeSec * 4) * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.scale(bot.facing, 1);

  // 1. Acoustic Ripple Fins (lateral oscillating translucent fins)
  if (morph.acousticFins > 0.16) {
    const finLen = 10 + morph.acousticFins * 15;
    const flap = Math.sin(timeSec * 5.2 + bot.walkPhase) * 5;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(side * (rx * 0.8), -ry * 0.15);
      ctx.quadraticCurveTo(
        side * (rx + finLen * 0.72),
        -ry * 0.4 + flap * side,
        side * (rx + finLen),
        ry * 0.15 - flap * 0.5 * side,
      );
      ctx.quadraticCurveTo(side * (rx + finLen * 0.5), ry * 0.45, side * (rx * 0.76), ry * 0.3);
      ctx.closePath();
      ctx.fillStyle = 'rgba(128, 232, 234, 0.38)';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 2. Locomotive Limbs (0 to 4 articulated spring-damped leg linkages)
  if (morph.limbCount > 0) {
    const offsets =
      morph.limbCount === 1
        ? [0]
        : morph.limbCount === 2
          ? [-rx * 0.48, rx * 0.48]
          : morph.limbCount === 3
            ? [-rx * 0.58, 0, rx * 0.58]
            : [-rx * 0.66, -rx * 0.24, rx * 0.24, rx * 0.66];

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    offsets.forEach((ox, idx) => {
      const swing = Math.sin(bot.walkPhase + idx * 1.4) * 5.2;
      const footY = ry + 10 + Math.cos(bot.walkPhase + idx * 1.4) * 2;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(ox, ry * 0.62);
      ctx.quadraticCurveTo(ox + swing * 0.5, ry + 4, ox + swing, footY);
      ctx.stroke();

      ctx.strokeStyle = `hsla(${morph.hue}, 38%, 74%, 0.9)`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ox, ry * 0.62);
      ctx.quadraticCurveTo(ox + swing * 0.5, ry + 4, ox + swing, footY);
      ctx.stroke();
    });
  }

  // 3. Sensory Antennae (0 to 2 curved flexible whiskers)
  if (morph.antennaeCount > 0) {
    const antDirs = morph.antennaeCount === 1 ? [0.22] : [-0.42, 0.42];
    antDirs.forEach((dir, idx) => {
      const sway = Math.sin(timeSec * 3.8 + bot.walkPhase + idx) * 4.5;
      const startX = dir * rx * 0.85;
      const startY = -ry * 0.85;
      const tipX = startX + dir * 18 + sway;
      const tipY = startY - 14 - Math.abs(dir) * 4;

      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo(startX + dir * 10, startY - 12, tipX, tipY);
      ctx.stroke();

      ctx.drawImage(glows.cyan, tipX - 8, tipY - 8, 16, 16);
      ctx.fillStyle = '#c8fbff';
      ctx.beginPath();
      ctx.arc(tipX, tipY, 2.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    });
  }

  // 4. Two-Pass Organic Ink Body (translucent watercolor wash + outer contour)
  drawOvalBodyPath(ctx, rx, ry, wobble);
  const bodyGrad = ctx.createRadialGradient(-rx * 0.25, -ry * 0.28, 2, 0, 0, rx * 1.2);
  bodyGrad.addColorStop(0, `hsla(${morph.hue}, 56%, 92%, 0.94)`);
  bodyGrad.addColorStop(0.58, `hsla(${morph.hue}, 42%, 80%, 0.86)`);
  bodyGrad.addColorStop(1, `hsla(${morph.hue + 14}, 34%, 64%, 0.84)`);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Pass 1: primary dark sepia-charcoal organic contour
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Pass 2: subtle sketchy inner ink line offset for sketchbook warmth
  ctx.save();
  ctx.translate(0.5, -0.4);
  drawOvalBodyPath(ctx, rx * 0.92, ry * 0.9, wobble * 0.6);
  ctx.strokeStyle = 'rgba(35, 32, 38, 0.22)';
  ctx.lineWidth = 1.0;
  ctx.stroke();
  ctx.restore();

  // 5. Bioluminescent Core inside translucent body
  const coreRadius = rx * 0.42;
  const coreSpriteSize = coreRadius * (3.8 + glowIntensity * 2.1);
  ctx.save();
  ctx.globalAlpha = Math.min(1, 0.45 + glowIntensity * 0.55);
  ctx.drawImage(
    glows.amber,
    -coreSpriteSize * 0.5,
    -coreSpriteSize * 0.44,
    coreSpriteSize,
    coreSpriteSize,
  );
  ctx.restore();

  ctx.fillStyle = `rgba(255, 232, 152, ${0.55 + glowIntensity * 0.4})`;
  ctx.beginPath();
  ctx.arc(0, 1.5, coreRadius * (0.55 + pulse * 0.12), 0, Math.PI * 2);
  ctx.fill();

  // 6. Moss Filtration Cap / Gills atop silhouette
  if (morph.mossCap > 0.18) {
    const puffs = Math.min(5, 2 + Math.floor(morph.mossCap * 3.5));
    const capSpan = rx * (0.62 + morph.mossCap * 0.28);
    ctx.fillStyle = 'rgba(116, 162, 92, 0.92)';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    for (let p = 0; p < puffs; p++) {
      const t = puffs === 1 ? 0 : p / (puffs - 1) - 0.5;
      const px = t * capSpan * 1.3;
      const py = -ry * 0.8 + Math.abs(t) * 5;
      const pr = 4.2 + morph.mossCap * 4.5 + (p % 2 === 0 ? 1.5 : 0);
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // 7. Manipulator Pincers (dexterous builder arms)
  if (morph.pincers > 0.2) {
    const reach = 7 + morph.pincers * 8;
    const armY = ry * 0.1;
    const clawBob = Math.sin(timeSec * 3.5 + bot.walkPhase) * 2.5;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(rx * 0.72, armY);
    ctx.quadraticCurveTo(rx + reach * 0.65, armY - 4 + clawBob, rx + reach, armY + 2 + clawBob);
    ctx.stroke();
    // Little fork pincer
    ctx.beginPath();
    ctx.moveTo(rx + reach, armY + 2 + clawBob);
    ctx.lineTo(rx + reach + 4, armY - 2 + clawBob);
    ctx.moveTo(rx + reach, armY + 2 + clawBob);
    ctx.lineTo(rx + reach + 4, armY + 5 + clawBob);
    ctx.stroke();
  }

  // 8. Cute dual-dot optical markers (facing forward)
  const eyeX = rx * 0.34;
  const eyeY = -ry * 0.24;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(eyeX - 4.4, eyeY, 2.35, 0, Math.PI * 2);
  ctx.arc(eyeX + 3.4, eyeY, 2.35, 0, Math.PI * 2);
  ctx.fill();

  // Tiny eye specular highlights
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.arc(eyeX - 5.1, eyeY - 0.8, 0.85, 0, Math.PI * 2);
  ctx.arc(eyeX + 2.7, eyeY - 0.8, 0.85, 0, Math.PI * 2);
  ctx.fill();

  // Tiny soft mouth curve
  ctx.strokeStyle = 'rgba(35, 32, 38, 0.55)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(eyeX - 0.5, eyeY + 3.5, 2.4, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  ctx.restore();
}
