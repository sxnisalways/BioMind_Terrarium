import {
  MAX_BOTS,
  MAX_STRUCTURES,
  type TerrariumState,
  type WeatherData,
} from './types';

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1920;

const THAI_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Noto Sans Thai", "Sarabun", "Thonburi", "Sukhumvit Set", "Segoe UI", sans-serif';

export interface ShareCardOptions {
  state: TerrariumState;
  weather: WeatherData;
  sourceCanvas: HTMLCanvasElement | null;
  nowMs?: number;
}

export interface ShareCardResult {
  blob: Blob | null;
  dataUrl: string;
  width: number;
  height: number;
  filename: string;
}

function formatThaiHeaderDate(nowMs: number): string {
  try {
    const d = new Date(nowMs);
    return new Intl.DateTimeFormat('th-TH', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return new Date(nowMs).toISOString().slice(0, 16).replace('T', ' ');
  }
}

function pickFeaturedThaiThought(state: TerrariumState): {
  lineageId: string;
  quote: string;
} {
  if (state.bots.length === 0) {
    return {
      lineageId: 'BioMind',
      quote: 'โดมกำลังเติบโตอย่างเงียบสงบ…',
    };
  }
  const best = [...state.bots].sort((a, b) => b.fitness - a.fitness)[0];
  const raw = best.thoughtText?.trim() || 'กำลังสำรวจลานมอสและแสงแดดอุ่น';
  return {
    lineageId: best.lineageId,
    quote: raw,
  };
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapThaiText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3,
): string[] {
  const chars = Array.from(text);
  const lines: string[] = [];
  let line = '';
  for (const ch of chars) {
    const candidate = line + ch;
    if (ctx.measureText(candidate).width > maxWidth && line.length > 0) {
      lines.push(line);
      line = ch;
      if (lines.length === maxLines - 1) {
        break;
      }
    } else {
      line = candidate;
    }
  }
  if (line.length > 0) {
    const remaining = chars.slice(lines.join('').length).join('');
    let tail = remaining || line;
    if (lines.length === maxLines - 1 && ctx.measureText(tail).width > maxWidth) {
      while (tail.length > 1 && ctx.measureText(`${tail}…`).width > maxWidth) {
        tail = tail.slice(0, -1);
      }
      tail = `${tail}…`;
    }
    lines.push(tail);
  }
  return lines;
}

/**
 * Renders a 1080x1920 (9:16) Daily Field-Note PNG card in Bioluminescent Sketchbook style.
 * Blur-free offscreen Canvas 2D, zero external CDN fonts or assets.
 */
export function renderFieldNoteCardCanvas(options: ShareCardOptions): HTMLCanvasElement {
  const { state, weather, sourceCanvas, nowMs = Date.now() } = options;
  const canvas = document.createElement('canvas');
  canvas.width = SHARE_CARD_WIDTH;
  canvas.height = SHARE_CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // 1. Dusk-to-parchment Bioluminescent Sketchbook background
  const bg = ctx.createLinearGradient(0, 0, 0, SHARE_CARD_HEIGHT);
  bg.addColorStop(0, '#141c2c');
  bg.addColorStop(0.5, '#253147');
  bg.addColorStop(0.84, '#6b6359');
  bg.addColorStop(1, '#c8bba1');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);

  // Subtle decorative notebook border
  roundRectPath(ctx, 44, 44, SHARE_CARD_WIDTH - 88, SHARE_CARD_HEIGHT - 88, 48);
  ctx.strokeStyle = 'rgba(246, 209, 120, 0.36)';
  ctx.lineWidth = 3;
  ctx.stroke();

  roundRectPath(ctx, 58, 58, SHARE_CARD_WIDTH - 116, SHARE_CARD_HEIGHT - 116, 40);
  ctx.strokeStyle = 'rgba(243, 234, 216, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Soft stars
  ctx.fillStyle = 'rgba(255, 248, 224, 0.45)';
  const starCoords = [
    [120, 140, 2.5], [960, 175, 3.0], [880, 120, 2.0], [180, 260, 2.2],
    [940, 310, 2.4], [140, 1180, 2.0], [950, 1120, 2.6],
  ];
  for (const [sx, sy, sr] of starCoords) {
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Header
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f6d178';
  ctx.font = `700 28px ${THAI_FONT_STACK}`;
  ctx.fillText('บันทึกภาคสนามประจำวัน • FIELD NOTE', SHARE_CARD_WIDTH * 0.5, 134);

  ctx.fillStyle = '#fff6e2';
  ctx.font = `700 66px ${THAI_FONT_STACK}`;
  ctx.fillText('BioMind Terrarium', SHARE_CARD_WIDTH * 0.5, 212);

  const weatherLine = `${formatThaiHeaderDate(nowMs)}  •  ${Math.round(weather.temperatureC)}°C · PM2.5 ${Math.round(weather.pm25)}`;
  ctx.fillStyle = 'rgba(243, 234, 216, 0.85)';
  ctx.font = `500 30px ${THAI_FONT_STACK}`;
  ctx.fillText(weatherLine, SHARE_CARD_WIDTH * 0.5, 268);

  // 3. Circular Glass Dome Snapshot Frame
  const domeCx = SHARE_CARD_WIDTH * 0.5;
  const domeCy = 755;
  const domeR = 408;

  // Soft outer glow halo (pre-computed radial gradient)
  const halo = ctx.createRadialGradient(domeCx, domeCy, domeR * 0.85, domeCx, domeCy, domeR + 68);
  halo.addColorStop(0, 'rgba(107, 229, 232, 0.22)');
  halo.addColorStop(1, 'rgba(107, 229, 232, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(domeCx, domeCy, domeR + 68, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(domeCx, domeCy, domeR, 0, Math.PI * 2);
  ctx.clip();

  if (sourceCanvas && sourceCanvas.width > 0 && sourceCanvas.height > 0) {
    // Center-crop square snapshot from active terrarium canvas
    const srcSize = Math.min(sourceCanvas.width, sourceCanvas.height);
    const sx = (sourceCanvas.width - srcSize) * 0.5;
    const sy = (sourceCanvas.height - srcSize) * 0.5;
    ctx.drawImage(
      sourceCanvas,
      sx,
      sy,
      srcSize,
      srcSize,
      domeCx - domeR,
      domeCy - domeR,
      domeR * 2,
      domeR * 2,
    );
  } else {
    ctx.fillStyle = '#203044';
    ctx.fillRect(domeCx - domeR, domeCy - domeR, domeR * 2, domeR * 2);
  }
  ctx.restore();

  // Hand-drawn ink rim
  ctx.strokeStyle = '#232026';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(domeCx, domeCy, domeR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(244, 236, 218, 0.72)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(domeCx, domeCy, domeR - 8, 0, Math.PI * 2);
  ctx.stroke();

  // 4. Compact Metric Chips
  const metrics = [
    { label: 'รุ่น', value: `${state.maxGeneration}`, accent: '#f6d178' },
    { label: 'บอท', value: `${state.bots.length}/${MAX_BOTS}`, accent: '#9ef2f5' },
    { label: 'โครงสร้าง', value: `${state.structures.length}/${MAX_STRUCTURES}`, accent: '#b7e8ad' },
    { label: 'เมล็ด', value: `${state.discoveredSeeds.length}`, accent: '#e0c7ff' },
    { label: 'Fitness', value: `${Math.round(state.bestHistoricalFitness)}`, accent: '#ffd2a6' },
  ];

  const chipRow1 = metrics.slice(0, 3);
  const chipRow2 = metrics.slice(3);
  const drawChip = (
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    value: string,
    accent: string,
  ) => {
    roundRectPath(ctx, x, y, w, h, 26);
    ctx.fillStyle = 'rgba(20, 28, 42, 0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(243, 234, 216, 0.28)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(243, 234, 216, 0.72)';
    ctx.font = `500 24px ${THAI_FONT_STACK}`;
    ctx.fillText(label, x + w * 0.5, y + 44);

    ctx.fillStyle = accent;
    ctx.font = `700 44px ${THAI_FONT_STACK}`;
    ctx.fillText(value, x + w * 0.5, y + 98);
  };

  const row1W = 286;
  const gap = 24;
  const row1Start = (SHARE_CARD_WIDTH - (row1W * 3 + gap * 2)) * 0.5;
  chipRow1.forEach((m, idx) => {
    drawChip(row1Start + idx * (row1W + gap), 1245, row1W, 128, m.label, m.value, m.accent);
  });

  const row2W = 360;
  const row2Start = (SHARE_CARD_WIDTH - (row2W * 2 + gap)) * 0.5;
  chipRow2.forEach((m, idx) => {
    drawChip(row2Start + idx * (row2W + gap), 1396, row2W, 128, m.label, m.value, m.accent);
  });

  // 5. Featured Live Thai Bot Thought Quote Card
  const featured = pickFeaturedThaiThought(state);
  roundRectPath(ctx, 110, 1568, SHARE_CARD_WIDTH - 220, 210, 32);
  ctx.fillStyle = 'rgba(20, 28, 42, 0.84)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(246, 209, 120, 0.5)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff8e7';
  ctx.font = `600 34px ${THAI_FONT_STACK}`;
  const quoteLines = wrapThaiText(ctx, `“${featured.quote}”`, SHARE_CARD_WIDTH - 300, 2);
  quoteLines.forEach((ln, idx) => {
    ctx.fillText(ln, SHARE_CARD_WIDTH * 0.5, 1648 + idx * 48);
  });

  ctx.fillStyle = '#f6d178';
  ctx.font = `500 24px ${THAI_FONT_STACK}`;
  ctx.fillText(`— ${featured.lineageId}`, SHARE_CARD_WIDTH * 0.5, 1748);

  // 6. Subtle Footer
  ctx.fillStyle = 'rgba(35, 32, 38, 0.72)';
  ctx.font = `600 24px ${THAI_FONT_STACK}`;
  ctx.fillText('On-Device Neuroevolution • Zero-Cost Bioluminescent Terrarium', SHARE_CARD_WIDTH * 0.5, 1838);

  return canvas;
}

export async function exportFieldNotePng(
  options: ShareCardOptions & { download?: boolean },
): Promise<ShareCardResult> {
  const cardCanvas = renderFieldNoteCardCanvas(options);
  const now = options.nowMs ?? Date.now();
  const stamp = new Date(now).toISOString().slice(0, 10);
  const filename = `biomind-field-note-${stamp}.png`;
  const dataUrl = cardCanvas.toDataURL('image/png');

  const blob = await new Promise<Blob | null>((resolve) => {
    if (typeof cardCanvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    cardCanvas.toBlob((b) => resolve(b), 'image/png');
  });

  if (options.download !== false && typeof document !== 'undefined') {
    try {
      const url = blob && typeof URL !== 'undefined' && URL.createObjectURL
        ? URL.createObjectURL(blob)
        : dataUrl;
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (blob && typeof URL !== 'undefined' && URL.revokeObjectURL && url.startsWith('blob:')) {
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
    } catch {
      // Safe fallback for restricted browsers/headless environments.
    }
  }

  return {
    blob,
    dataUrl,
    width: cardCanvas.width,
    height: cardCanvas.height,
    filename,
  };
}
