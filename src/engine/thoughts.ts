import { getSeedById } from '../data/starterSeeds';
import type {
  Bot,
  BotRecentAction,
  CustomKnowledgeSeed,
  SeedId,
  Structure,
  WeatherData,
} from './types';

/** Max recommended character count for floating thought bubbles (compact pill). */
export const MAX_BUBBLE_THOUGHT_LEN = 28;
/** Max character count for Bot Inspector live thought card. */
export const MAX_INSPECTOR_THOUGHT_LEN = 60;
/** Anti-clutter guardrail: max total floating thought bubbles visible at once. */
export const MAX_VISIBLE_THOUGHT_BUBBLES = 2;

export const THOUGHT_COOLDOWN_MIN_SEC = 2.6;
export const THOUGHT_COOLDOWN_MAX_SEC = 4.2;

export type ThoughtMood =
  | 'hungry'
  | 'rain'
  | 'pm25'
  | 'night'
  | 'seed'
  | 'build'
  | 'upgrade'
  | 'evolved'
  | 'explore'
  | 'calm';

export interface BotThought {
  bubble: string;
  detail: string;
  mood: ThoughtMood;
  priority: number;
}

export interface ThoughtContext {
  weather: WeatherData;
  nearestStructure?: Structure | null;
  customSeeds?: CustomKnowledgeSeed[];
  simTimeSec?: number;
  recentAction?: BotRecentAction;
  seedIdOverride?: SeedId;
}

export interface VisibleThoughtBubble {
  botId: string;
  text: string;
  mood: ThoughtMood;
  alpha: number;
  isSelected: boolean;
}

function clampText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function pick<T>(options: readonly T[], seed: number): T {
  return options[seed % options.length];
}

function resolveSeedLabel(seedId: SeedId, customSeeds?: CustomKnowledgeSeed[]): string {
  const info = getSeedById(seedId, customSeeds);
  const raw = (info?.name ?? String(seedId)).trim();
  // Keep interpolated label concise for bubble pill readability
  return raw.length > 10 ? `${raw.slice(0, 9).trimEnd()}…` : raw;
}

/**
 * Zero-cost deterministic Thai Thought Engine.
 * Maps a bot's live internal state, neural activations, weather, and recent actions
 * into concise, natural, playful Thai thoughts.
 */
export function deriveBotThought(bot: Bot, ctx: ThoughtContext): BotThought {
  const { weather, nearestStructure, customSeeds } = ctx;
  const action = ctx.recentAction ?? bot.recentAction ?? 'idle';
  const energyRatio = bot.energy / Math.max(1, bot.maxEnergy);
  const rainNorm = Math.min(1, weather.precipitationMm / 12);
  const pm25Norm = Math.min(1, weather.pm25 / 120);
  const isNight = !weather.isDay || weather.mode === 'deep_night';
  const isColabBot = bot.lineageId.startsWith('Colab-') || bot.genome.lineageTag.startsWith('Colab-');

  const outputs = bot.lastActivation?.outputs ?? [0, 0, 0, 0];
  const hiddenAbs = bot.lastActivation?.meanHiddenAbs ?? 0;
  const driveMag = Math.hypot(outputs[0] ?? 0, outputs[1] ?? 0);
  const restDrive = outputs[3] ?? 0;

  const bucket = Math.floor((ctx.simTimeSec ?? 0) / 3.2);
  const seed = hashSeed(`${bot.id}:${bucket}:${action}:${bot.seedCountTotal}:${bot.structureWork}`);

  // 1. Immediate action triggers: Building / Upgrading structure
  if (action === 'upgrading') {
    const bubble = pick(
      ['เย้! อัปเกรดสำเร็จแล้ว', 'หอคอยสวยขึ้นเยอะเลย', 'ต่อเติมได้อีกขั้น!'],
      seed,
    );
    return {
      bubble: clampText(bubble, MAX_BUBBLE_THOUGHT_LEN),
      detail: clampText('เย้! อัปเกรดโครงสร้างบนที่ราบมอสสำเร็จแล้ว', MAX_INSPECTOR_THOUGHT_LEN),
      mood: 'upgrade',
      priority: 100,
    };
  }
  if (action === 'building') {
    const bubble = pick(
      ['กำลังต่อเติมโดม...', 'ช่วยกันสร้างบ้านใหม่', 'เรียงหินทีละก้อนนะ'],
      seed,
    );
    return {
      bubble: clampText(bubble, MAX_BUBBLE_THOUGHT_LEN),
      detail: clampText('กำลังรวมเมล็ดความรู้เพื่อต่อเติมสิ่งปลูกสร้าง...', MAX_INSPECTOR_THOUGHT_LEN),
      mood: 'build',
      priority: 96,
    };
  }

  // 2. Carrying / picking up Knowledge Seed
  const carriedSeedId =
    ctx.seedIdOverride ??
    bot.lastThoughtSeedId ??
    (bot.seedsCollected.length > 0 ? bot.seedsCollected[bot.seedsCollected.length - 1] : undefined);
  if (carriedSeedId && (action === 'seed_pickup' || bot.seedsCollected.length > 0)) {
    const label = resolveSeedLabel(carriedSeedId, customSeeds);
    const bubbleOpts = [
      `ได้เมล็ด ${label} แล้ว!`,
      `ลองผสม ${label} ดูดีไหมนะ`,
      `เก็บ ${label} ไว้ในตัวก่อน`,
    ];
    const detailOpts = [
      `ได้เมล็ด ${label} แล้ว ลองไปหาคู่อื่นมาผสมกัน`,
      `กำลังถือเมล็ด ${label} อยู่ เผื่อสร้างของใหม่ได้`,
    ];
    return {
      bubble: clampText(pick(bubbleOpts, seed), MAX_BUBBLE_THOUGHT_LEN),
      detail: clampText(pick(detailOpts, seed), MAX_INSPECTOR_THOUGHT_LEN),
      mood: 'seed',
      priority: action === 'seed_pickup' ? 92 : 76,
    };
  }

  // 3. Low energy / hungry
  if (energyRatio < 0.34) {
    const bubble = pick(
      ['หิวแล้ว... ไปหาของกินก่อน', 'พลังงานใกล้หมด ขอพักแป๊บ', 'ท้องร้องแล้ว แวะกินหน่อย'],
      seed,
    );
    return {
      bubble: clampText(bubble, MAX_BUBBLE_THOUGHT_LEN),
      detail: clampText('พลังงานเหลือน้อยแล้ว ต้องรีบตามหาหยดอาหารบนพื้นมอส', MAX_INSPECTOR_THOUGHT_LEN),
      mood: 'hungry',
      priority: 90,
    };
  }

  // 4. Heavy rain / shelter seeking
  if (rainNorm >= 0.42 || weather.mode === 'heavy_rain') {
    const hasShelter = nearestStructure?.kind === 'rain_dome';
    const bubble = hasShelter
      ? pick(['หลบฝนใต้โดม อุ่นดีจัง', 'ฝนตกหนัก! รีบหลบเข้าโดม'], seed)
      : pick(['ฝนตกหนัก! รีบหลบเข้าโดม', 'ตัวเปียกหมดแล้ว...', 'น้ำฝนไหลลงบ่อใหญ่เลย'], seed);
    return {
      bubble: clampText(bubble, MAX_BUBBLE_THOUGHT_LEN),
      detail: clampText(
        hasShelter
          ? 'ฝนตกหนัก แต่หลบอยู่ใกล้โดมกันฝนเลยอุ่นใจขึ้น'
          : 'ฝนตกหนักมาก ตัวเปียกหมดแล้ว กำลังมองหาโดมหลบฝน',
        MAX_INSPECTOR_THOUGHT_LEN,
      ),
      mood: 'rain',
      priority: 85,
    };
  }

  // 5. High PM2.5 smog
  if (pm25Norm >= 0.4 || weather.mode === 'high_pm25') {
    const hasFilter = nearestStructure?.kind === 'moss_filter_tower';
    const bubble = hasFilter
      ? pick(['ใกล้หอคอยมอส อากาศดีขึ้น', 'หายใจโล่งขึ้นหน่อยแล้ว'], seed)
      : pick(['ฝุ่นหนาจัง แสบหนวดเลย', 'ไปใกล้หอคอยมอสดีกว่า', 'หมอกฝุ่นเต็มโดมเลย...'], seed);
    return {
      bubble: clampText(bubble, MAX_BUBBLE_THOUGHT_LEN),
      detail: clampText(
        hasFilter
          ? 'อยู่ใกล้หอคอยมอสกรองฝุ่น ช่วยให้หายใจสบายขึ้นเยอะ'
          : 'ฝุ่น PM2.5 หนาจัง แสบหนวดไปหมด อยากไปใกล้หอคอยมอส',
        MAX_INSPECTOR_THOUGHT_LEN,
      ),
      mood: 'pm25',
      priority: 82,
    };
  }

  // 6. Colab upgraded or strongly evolved traits
  if (isColabBot && (seed % 3 === 0 || hiddenAbs > 0.35)) {
    const bubble = pick(
      ['สมองใหม่จาก Colab พร้อมลุย', 'คิดไวขึ้นเยอะเลยวันนี้', 'ลองทดสอบสมองใหม่กัน!'],
      seed,
    );
    return {
      bubble: clampText(bubble, MAX_BUBBLE_THOUGHT_LEN),
      detail: clampText('สมองอัปเกรดจาก Colab กำลังทำงานอย่างคล่องแคล่ว', MAX_INSPECTOR_THOUGHT_LEN),
      mood: 'evolved',
      priority: 72,
    };
  }

  if (
    bot.genome.morphology.limbPotential >= 0.55 &&
    bot.generation >= 1 &&
    seed % 4 === 0
  ) {
    return {
      bubble: clampText('ขางอกยาวแล้ว เดินไวขึ้น!', MAX_BUBBLE_THOUGHT_LEN),
      detail: clampText('วิวัฒนาการแล้ว ขายาวขึ้นทำให้เดินสำรวจได้ไวกว่าเดิม', MAX_INSPECTOR_THOUGHT_LEN),
      mood: 'evolved',
      priority: 65,
    };
  }

  // 7. Night / resting
  if (isNight || action === 'resting' || (restDrive > 0.45 && bot.zone === 'basin')) {
    const bubble =
      bot.zone === 'basin'
        ? pick(['มืดแล้ว ขอหลับใต้รากไม้', 'เงียบสงบดีจัง', 'น้ำในบ่อเย็นสบาย...'], seed)
        : pick(['กลางคืนแล้ว ตัวส่องแสงจัง', 'มืดแล้ว เดินช้าๆ ดีกว่า', 'เงียบสงบดีจัง'], seed);
    return {
      bubble: clampText(bubble, MAX_BUBBLE_THOUGHT_LEN),
      detail: clampText(
        bot.zone === 'basin'
          ? 'กลางคืนเงียบสงบมาก ขอพักผ่อนใกล้รากไม้ริมบ่อน้ำ'
          : 'ฟ้ามืดแล้ว แสงเรืองรองในตัวสว่างสวยขึ้นเยอะเลย',
        MAX_INSPECTOR_THOUGHT_LEN,
      ),
      mood: 'night',
      priority: 60,
    };
  }

  // 8. Exploring / high neural drive
  if (driveMag > 0.62 || hiddenAbs > 0.45 || action === 'exploring') {
    const bubble =
      bot.zone === 'ledge'
        ? pick(['ลมข้างบนเย็นสบายจัง', 'ข้างบนหน้าผามีอะไรนะ'], seed)
        : pick(['ข้างบนหน้าผามีอะไรนะ', 'ลองทางใหม่ดีกว่า', 'เดินสำรวจรอบๆ โดมกัน'], seed);
    return {
      bubble: clampText(bubble, MAX_BUBBLE_THOUGHT_LEN),
      detail: clampText('อยากรู้อยากเห็น ลองออกสำรวจมุมใหม่ๆ ในโดมแก้วดูดีกว่า', MAX_INSPECTOR_THOUGHT_LEN),
      mood: 'explore',
      priority: 52,
    };
  }

  // 9. Cozy calm fallback
  const calmBubble = pick(
    ['มอสนุ่มดีจังเลย', 'อากาศกำลังสบาย~', 'ลอยเล่นแถวนี้แป๊บนะ', 'วันนี้โดมดูสดใสจัง'],
    seed,
  );
  return {
    bubble: clampText(calmBubble, MAX_BUBBLE_THOUGHT_LEN),
    detail: clampText('อารมณ์ดี เดินเล่นช้าๆ บนลานมอสกลางโดม', MAX_INSPECTOR_THOUGHT_LEN),
    mood: 'calm',
    priority: 30,
  };
}

/**
 * Selects at most 2 visible floating thought bubbles for canvas rendering:
 * - Selected bot ALWAYS gets its bubble when present.
 * - At most 1 rotating ambient bubble fades gently in/out for visual calm.
 */
export function selectVisibleThoughtBubbles(
  bots: Bot[],
  selectedBotId: string | null,
  simTimeSec: number,
  ctx: ThoughtContext,
): VisibleThoughtBubble[] {
  if (bots.length === 0) return [];
  const result: VisibleThoughtBubble[] = [];

  if (selectedBotId) {
    const selected = bots.find((b) => b.id === selectedBotId);
    if (selected) {
      const text = selected.thoughtText ?? deriveBotThought(selected, ctx).bubble;
      const mood = deriveBotThought(selected, ctx).mood;
      result.push({
        botId: selected.id,
        text: clampText(text, MAX_BUBBLE_THOUGHT_LEN),
        mood,
        alpha: 0.96,
        isSelected: true,
      });
    }
  }

  // Ambient rotation: 4.5s slot with gentle fade in (0.6s) and fade out (0.8s)
  const slotDuration = 4.5;
  const phase = simTimeSec % slotDuration;
  const slotIndex = Math.floor(simTimeSec / slotDuration);

  let fade = 1;
  if (phase < 0.6) {
    fade = phase / 0.6;
  } else if (phase > slotDuration - 0.85) {
    fade = Math.max(0, (slotDuration - phase) / 0.85);
  }
  const ambientAlpha = 0.88 * fade;

  const candidates = bots.filter((b) => b.id !== selectedBotId);
  if (candidates.length > 0 && ambientAlpha > 0.04 && result.length < MAX_VISIBLE_THOUGHT_BUBBLES) {
    const chosen = candidates[slotIndex % candidates.length];
    const derived = deriveBotThought(chosen, ctx);
    const text = chosen.thoughtText ?? derived.bubble;
    result.push({
      botId: chosen.id,
      text: clampText(text, MAX_BUBBLE_THOUGHT_LEN),
      mood: derived.mood,
      alpha: ambientAlpha,
      isSelected: false,
    });
  }

  return result.slice(0, MAX_VISIBLE_THOUGHT_BUBBLES);
}
