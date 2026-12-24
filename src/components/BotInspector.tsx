import { getSeedById } from '../data/starterSeeds';
import { deriveMorphology } from '../engine/morphology';
import { deriveBotThought } from '../engine/thoughts';
import type { Bot, CustomKnowledgeSeed, EcoZoneId, WeatherData } from '../engine/types';

interface BotInspectorProps {
  bot: Bot;
  weather: WeatherData;
  simTimeSec: number;
  customSeeds?: CustomKnowledgeSeed[];
  onExportCheckpoint?: (bot: Bot) => void;
  onClose: () => void;
}

const ZONE_TH: Record<EcoZoneId, string> = {
  sky: 'ท้องฟ้า',
  ledge: 'หน้าผา',
  plateau: 'ลานมอส',
  basin: 'บ่อน้ำใต้ราก',
};

const INPUT_TH = [
  'พลังงาน',
  'อาหาร X',
  'อาหาร Y',
  'ที่หลบ X',
  'ที่หลบ Y',
  'เมล็ด X',
  'เมล็ด Y',
  'ฝน',
  'ฝุ่น',
  'แสง',
];

const OUTPUT_TH = ['เดิน X', 'เดิน Y', 'โต้ตอบ', 'พัก'];

function BipolarBar({ label, value }: { label: string; value: number }) {
  const clamped = Math.max(-1, Math.min(1, value));
  const widthPct = Math.abs(clamped) * 50;
  const positive = clamped >= 0;
  return (
    <div className="flex items-center gap-2 text-[10px]">
      <span className="w-14 shrink-0 truncate text-[#f3ead8]/75">{label}</span>
      <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-black/40">
        <div className="absolute inset-y-0 left-1/2 w-px bg-white/25" />
        <div
          className="absolute inset-y-0 rounded-full transition-[width,left] duration-100"
          style={{
            left: positive ? '50%' : `${50 - widthPct}%`,
            width: `${widthPct}%`,
            backgroundColor: positive ? '#6be5e8' : '#f6c768',
          }}
        />
      </div>
      <span className="w-9 shrink-0 text-right font-mono text-[#f3ead8]/80">
        {clamped >= 0 ? `+${clamped.toFixed(1)}` : clamped.toFixed(1)}
      </span>
    </div>
  );
}

export function BotInspector({
  bot,
  weather,
  simTimeSec,
  customSeeds,
  onExportCheckpoint,
  onClose,
}: BotInspectorProps) {
  const morph = deriveMorphology(bot);
  const energyPct = Math.round((bot.energy / Math.max(1, bot.maxEnergy)) * 100);
  const derived = deriveBotThought(bot, { weather, customSeeds, simTimeSec });
  const liveThought = bot.thoughtDetail ?? bot.thoughtText ?? derived.detail;

  return (
    <aside
      data-testid="bot-inspector-modal"
      aria-label={`ข้อมูลบอท ${bot.lineageId}`}
      className="hud-glass fixed inset-x-3 bottom-[78px] top-[128px] z-30 mx-auto flex max-w-md flex-col overflow-hidden rounded-3xl text-[#f3ead8] sm:left-auto sm:right-4 sm:top-[76px] sm:mx-0 sm:w-[348px]"
    >
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold tracking-wider text-[#f6d178]">
            ส่องน้อง
          </div>
          <h2 className="truncate font-sketch text-lg font-semibold">
            {bot.lineageId}
            <span className="ml-2 text-xs font-normal text-[#f3ead8]/65">
              รุ่น {bot.generation}
            </span>
          </h2>
        </div>
        <button
          type="button"
          data-testid="close-inspector-btn"
          onClick={onClose}
          aria-label="ปิดหน้าต่าง"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/15 text-[#f3ead8]/85 hover:bg-white/10"
        >
          ✕
        </button>
      </div>

      <div className="thin-scroll flex-1 space-y-3.5 overflow-y-auto p-4">
        {/* Live Thai Thought Card */}
        <div
          data-testid="bot-thought-card"
          className="rounded-2xl border border-[#f6d178]/45 bg-[#f6e8c8]/15 p-3"
        >
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold tracking-wide text-[#f6d178]">
            <span className="inline-block h-2 w-2 rounded-full bg-[#f6d178]" />
            <span>กำลังคิด</span>
          </div>
          <p className="text-sm font-medium leading-snug text-[#fff6df]">
            “{liveThought}”
          </p>
        </div>

        {/* Compact Vital Pills */}
        <div className="space-y-2 text-xs">
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <span className="rounded-full bg-black/30 px-2.5 py-1 text-[#b7e8ad]">
              {ZONE_TH[bot.zone]}
            </span>
            <span className="rounded-full bg-black/30 px-2.5 py-1 font-mono text-[#f6d178]">
              ฟิตเนส {bot.fitness.toFixed(0)}
            </span>
            <span className="rounded-full bg-black/30 px-2.5 py-1 font-mono text-[#f3ead8]/85">
              อยู่ {Math.floor(bot.survivalSec)}วิ
            </span>
            <span className="rounded-full bg-black/30 px-2.5 py-1 font-mono text-[#9ef2f5]">
              เมล็ด {bot.seedCountTotal}
            </span>
            <span className="rounded-full bg-black/30 px-2.5 py-1 font-mono text-[#f3ead8]/85">
              สร้าง {bot.structureWork}
            </span>
          </div>

          <div className="rounded-2xl bg-black/25 p-2.5">
            <div className="mb-1 flex justify-between text-[10px]">
              <span className="text-[#f3ead8]/65">พลังงาน</span>
              <span className="font-mono">{energyPct}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-black/45">
              <div
                className="h-full rounded-full transition-all duration-150"
                style={{
                  width: `${Math.max(0, Math.min(100, energyPct))}%`,
                  background: energyPct > 50 ? 'linear-gradient(90deg,#6ab36d,#9ef2b5)' : energyPct > 25 ? '#f6c768' : '#df8c8c',
                }}
              />
            </div>
          </div>
        </div>

        {/* Trait Pills & Compact Stats */}
        <div>
          <h3 className="mb-1.5 text-[11px] font-semibold text-[#f3ead8]/75">
            ลักษณะเด่น
          </h3>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {morph.activeSkills.map((skill) => (
              <span
                key={skill}
                className="rounded-full border border-[#7ab66e]/40 bg-[#7ab66e]/15 px-2.5 py-0.5 text-[10px] text-[#c7f0bf]"
              >
                {skill}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-center text-[10px]">
            <div className="rounded-xl bg-black/25 p-2">
              <div className="text-[#f3ead8]/55">ขา</div>
              <div className="font-mono text-xs font-semibold">{morph.limbCount}/4</div>
            </div>
            <div className="rounded-xl bg-black/25 p-2">
              <div className="text-[#f3ead8]/55">หนวด</div>
              <div className="font-mono text-xs font-semibold">{morph.antennaeCount}/2</div>
            </div>
            <div className="rounded-xl bg-black/25 p-2">
              <div className="text-[#f3ead8]/55">แสงแกน</div>
              <div className="font-mono text-xs font-semibold">
                {Math.round(morph.coreLuminosity * 100)}%
              </div>
            </div>
            <div className="rounded-xl bg-black/25 p-2">
              <div className="text-[#f3ead8]/55">หมวกมอส</div>
              <div className="font-mono font-semibold">{Math.round(morph.mossCap * 100)}%</div>
            </div>
            <div className="rounded-xl bg-black/25 p-2">
              <div className="text-[#f3ead8]/55">ครีบเสียง</div>
              <div className="font-mono font-semibold">{Math.round(morph.acousticFins * 100)}%</div>
            </div>
            <div className="rounded-xl bg-black/25 p-2">
              <div className="text-[#f3ead8]/55">ก้าม</div>
              <div className="font-mono font-semibold">{Math.round(morph.pincers * 100)}%</div>
            </div>
          </div>
        </div>

        {/* Held Knowledge Seeds */}
        <div>
          <h3 className="mb-1.5 text-[11px] font-semibold text-[#f3ead8]/75">
            เมล็ดที่ถืออยู่
          </h3>
          {bot.seedsCollected.length === 0 ? (
            <p className="text-[11px] text-[#f3ead8]/45">ยังไม่มีเมล็ดในตัว</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {bot.seedsCollected.map((id, idx) => {
                const seed = getSeedById(id, customSeeds);
                return (
                  <span
                    key={`${id}-${idx}`}
                    className="rounded-full border px-2.5 py-0.5 text-[10px] font-medium"
                    style={{ borderColor: `${seed.color}88`, color: seed.color }}
                  >
                    {seed.name}
                  </span>
                );
              })}
            </div>
          )}
        </div>

        {/* Export Brain Checkpoint Button */}
        {onExportCheckpoint && (
          <button
            type="button"
            data-testid="inspector-export-brain-btn"
            onClick={() => onExportCheckpoint(bot)}
            className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[#f6c768]/50 bg-[#f6c768]/18 px-3 text-xs font-semibold text-[#ffe8b3] hover:bg-[#f6c768]/28"
          >
            ส่งออกสมอง (.json)
          </button>
        )}

        {/* Compact Neural Bars (10 -> 10 tanh -> 4) */}
        <div className="space-y-2.5" data-testid="neural-meters">
          <div>
            <div className="mb-1 flex items-center justify-between">
              <h3 className="text-[11px] font-semibold text-[#f6d178]">
                สมองชั้นกลาง (10)
              </h3>
              <span className="font-mono text-[10px] text-[#f3ead8]/60">
                |h| {bot.lastActivation.meanHiddenAbs.toFixed(2)}
              </span>
            </div>
            <div className="space-y-1 rounded-2xl bg-black/25 p-2" data-testid="hidden-activation-list">
              {bot.lastActivation.hidden.map((val, idx) => (
                <div key={idx} data-testid="hidden-neuron-meter">
                  <BipolarBar label={`H${idx + 1}`} value={val} />
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="mb-1 text-[11px] font-semibold text-[#9ef2f5]">
              การตัดสินใจ (4)
            </h3>
            <div className="space-y-1 rounded-2xl bg-black/25 p-2">
              {bot.lastActivation.outputs.map((val, idx) => (
                <BipolarBar key={idx} label={OUTPUT_TH[idx] ?? `O${idx + 1}`} value={val} />
              ))}
            </div>
          </div>

          <div>
            <h3 className="mb-1 text-[11px] font-semibold text-[#f3ead8]/70">
              ประสาทรับรู้ (10)
            </h3>
            <div className="space-y-1 rounded-2xl bg-black/25 p-2">
              {bot.lastActivation.inputs.map((val, idx) => (
                <BipolarBar key={idx} label={INPUT_TH[idx] ?? `I${idx + 1}`} value={val} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
