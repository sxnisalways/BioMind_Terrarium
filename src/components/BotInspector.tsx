import { getSeedById } from '../data/starterSeeds';
import { getZoneLabel } from '../engine/ecoZones';
import { deriveMorphology } from '../engine/morphology';
import { INPUT_LABELS, OUTPUT_LABELS } from '../engine/neural';
import type { Bot, CustomKnowledgeSeed } from '../engine/types';

interface BotInspectorProps {
  bot: Bot;
  customSeeds?: CustomKnowledgeSeed[];
  onExportCheckpoint?: (bot: Bot) => void;
  onClose: () => void;
}

function BipolarBar({ label, value }: { label: string; value: number }) {
  const clamped = Math.max(-1, Math.min(1, value));
  const widthPct = Math.abs(clamped) * 50;
  const positive = clamped >= 0;
  return (
    <div className="flex items-center gap-2 text-[10px]">
      <span className="w-20 shrink-0 truncate text-[#f3ead8]/75">{label}</span>
      <div className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-black/40">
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
      <span className="w-10 shrink-0 text-right font-mono text-[#f3ead8]/80">
        {clamped >= 0 ? `+${clamped.toFixed(2)}` : clamped.toFixed(2)}
      </span>
    </div>
  );
}

export function BotInspector({
  bot,
  customSeeds,
  onExportCheckpoint,
  onClose,
}: BotInspectorProps) {
  const morph = deriveMorphology(bot);
  const energyPct = Math.round((bot.energy / Math.max(1, bot.maxEnergy)) * 100);

  return (
    <aside
      data-testid="bot-inspector-modal"
      aria-label={`X-Ray Bot Inspector for ${bot.lineageId}`}
      className="hud-glass fixed inset-x-3 bottom-[78px] top-[128px] z-30 mx-auto flex max-w-md flex-col overflow-hidden rounded-3xl text-[#f3ead8] sm:left-auto sm:right-4 sm:top-[76px] sm:mx-0 sm:w-[360px]"
    >
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-[#f6d178]">
            X-Ray Bot Inspector
          </div>
          <h2 className="truncate font-sketch text-lg font-semibold">
            {bot.lineageId}
            <span className="ml-2 text-xs font-normal text-[#f3ead8]/65">
              Gen {bot.generation}
            </span>
          </h2>
        </div>
        <button
          type="button"
          data-testid="close-inspector-btn"
          onClick={onClose}
          aria-label="Close bot inspector"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/15 text-[#f3ead8]/85 hover:bg-white/10"
        >
          ✕
        </button>
      </div>

      <div className="thin-scroll flex-1 space-y-4 overflow-y-auto p-4">
        {/* Core Vital Meters */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-2xl bg-black/25 p-2.5">
            <div className="text-[10px] text-[#f3ead8]/55">Eco Zone</div>
            <div className="mt-0.5 font-medium text-[#b7e8ad]">{getZoneLabel(bot.zone)}</div>
          </div>
          <div className="rounded-2xl bg-black/25 p-2.5">
            <div className="text-[10px] text-[#f3ead8]/55">Fitness Score</div>
            <div className="mt-0.5 font-mono font-semibold text-[#f6d178]">
              {bot.fitness.toFixed(1)}
            </div>
          </div>
          <div className="col-span-2 rounded-2xl bg-black/25 p-2.5">
            <div className="mb-1 flex justify-between text-[10px]">
              <span className="text-[#f3ead8]/60">Metabolic Energy</span>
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
            <div className="mt-1.5 flex justify-between text-[10px] text-[#f3ead8]/60">
              <span>Survived {Math.floor(bot.survivalSec)}s</span>
              <span>Seeds {bot.seedCountTotal}</span>
              <span>Builds {bot.structureWork}</span>
            </div>
          </div>
        </div>

        {/* Export Brain Checkpoint Button */}
        {onExportCheckpoint && (
          <button
            type="button"
            data-testid="inspector-export-brain-btn"
            onClick={() => onExportCheckpoint(bot)}
            className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[#f6c768]/50 bg-[#f6c768]/18 px-3 text-xs font-semibold text-[#ffe8b3] hover:bg-[#f6c768]/28"
          >
            Export Brain Checkpoint (.json)
          </button>
        )}

        {/* Morphology & Skills */}
        <div>
          <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#f3ead8]/70">
            Morphology & Active Skills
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
              <div className="text-[#f3ead8]/50">Limbs</div>
              <div className="font-mono text-sm font-semibold">{morph.limbCount}/4</div>
            </div>
            <div className="rounded-xl bg-black/25 p-2">
              <div className="text-[#f3ead8]/50">Antennae</div>
              <div className="font-mono text-sm font-semibold">{morph.antennaeCount}/2</div>
            </div>
            <div className="rounded-xl bg-black/25 p-2">
              <div className="text-[#f3ead8]/50">Core Glow</div>
              <div className="font-mono text-sm font-semibold">
                {Math.round(morph.coreLuminosity * 100)}%
              </div>
            </div>
            <div className="rounded-xl bg-black/25 p-2">
              <div className="text-[#f3ead8]/50">Moss Cap</div>
              <div className="font-mono font-semibold">{Math.round(morph.mossCap * 100)}%</div>
            </div>
            <div className="rounded-xl bg-black/25 p-2">
              <div className="text-[#f3ead8]/50">Fins</div>
              <div className="font-mono font-semibold">{Math.round(morph.acousticFins * 100)}%</div>
            </div>
            <div className="rounded-xl bg-black/25 p-2">
              <div className="text-[#f3ead8]/50">Pincers</div>
              <div className="font-mono font-semibold">{Math.round(morph.pincers * 100)}%</div>
            </div>
          </div>
        </div>

        {/* Held Knowledge Seeds */}
        <div>
          <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#f3ead8]/70">
            Carried Knowledge Seeds
          </h3>
          {bot.seedsCollected.length === 0 ? (
            <p className="text-[11px] italic text-[#f3ead8]/50">
              No uncombined seeds carried yet.
            </p>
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

        {/* Live Neural Layer Activation Meters (10 -> 10 tanh -> 4) */}
        <div className="space-y-3" data-testid="neural-meters">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#f6d178]">
                Hidden Neurons (10 × tanh)
              </h3>
              <span className="font-mono text-[10px] text-[#f3ead8]/65">
                Mean |h|: {bot.lastActivation.meanHiddenAbs.toFixed(2)}
              </span>
            </div>
            <div className="space-y-1 rounded-2xl bg-black/25 p-2.5" data-testid="hidden-activation-list">
              {bot.lastActivation.hidden.map((val, idx) => (
                <div key={idx} data-testid="hidden-neuron-meter">
                  <BipolarBar label={`H${idx + 1}`} value={val} />
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9ef2f5]">
              Output Drives (4)
            </h3>
            <div className="space-y-1 rounded-2xl bg-black/25 p-2.5">
              {bot.lastActivation.outputs.map((val, idx) => (
                <BipolarBar key={idx} label={OUTPUT_LABELS[idx] ?? `O${idx + 1}`} value={val} />
              ))}
            </div>
          </div>

          <div>
            <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#f3ead8]/70">
              Sensory Inputs (10)
            </h3>
            <div className="space-y-1 rounded-2xl bg-black/25 p-2.5">
              {bot.lastActivation.inputs.map((val, idx) => (
                <BipolarBar key={idx} label={INPUT_LABELS[idx] ?? `I${idx + 1}`} value={val} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
