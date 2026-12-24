import { useState } from 'react';
import { STARTER_SEEDS, SYNERGY_RECIPES, getRecipeByKind, getSeedById } from '../data/starterSeeds';
import type { BrainCheckpointV1 } from '../engine/neural';
import type { SheetsSyncConfig } from '../engine/sheetsSync';
import type { CustomKnowledgeSeed, SeedId, Structure } from '../engine/types';
import { SyncPanel } from './SyncPanel';

interface KnowledgeDrawerProps {
  discoveredSeeds: SeedId[];
  seedCounts: Record<SeedId, number>;
  customSeeds: CustomKnowledgeSeed[];
  structures: Structure[];
  bestBotSummary: { lineageId: string; generation: number; fitness: number } | null;
  syncConfig: SheetsSyncConfig;
  syncBusy: boolean;
  onImportSeeds: (seeds: CustomKnowledgeSeed[], sourceLabel: string) => void;
  onSaveSyncUrl: (url: string) => void;
  onClearSyncUrl: () => void;
  onPullSheets: () => void;
  onPushSheets: () => void;
  onExportBestBrain: () => void;
  onImportBrainCheckpoint: (checkpoint: BrainCheckpointV1) => void;
  onFeedback: (message: string, tone: 'info' | 'warning') => void;
  onClose: () => void;
}

export function KnowledgeDrawer({
  discoveredSeeds,
  seedCounts,
  customSeeds,
  structures,
  bestBotSummary,
  syncConfig,
  syncBusy,
  onImportSeeds,
  onSaveSyncUrl,
  onClearSyncUrl,
  onPullSheets,
  onPushSheets,
  onExportBestBrain,
  onImportBrainCheckpoint,
  onFeedback,
  onClose,
}: KnowledgeDrawerProps) {
  const [tab, setTab] = useState<'almanac' | 'sync'>('almanac');
  const discoveredSet = new Set(discoveredSeeds);
  const totalPoolSize = STARTER_SEEDS.length + customSeeds.length;

  return (
    <aside
      data-testid="knowledge-drawer"
      aria-label="Knowledge Almanac"
      className="hud-glass fixed inset-x-3 bottom-[78px] top-[128px] z-30 mx-auto flex max-w-lg flex-col overflow-hidden rounded-3xl text-[#f3ead8] sm:top-[76px]"
    >
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
        <div>
          <h2 className="font-sketch text-lg font-semibold text-[#b7e8ad]">
            Knowledge Almanac
          </h2>
          <p className="text-[11px] text-[#f3ead8]/65">
            {discoveredSeeds.length}/{totalPoolSize} Seeds Discovered • {structures.length}/8 Structures Built
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close knowledge almanac"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/15 text-[#f3ead8]/85 hover:bg-white/10"
        >
          ✕
        </button>
      </div>

      {/* Mode Switcher Tabs (>= 44px height) */}
      <div className="grid grid-cols-2 gap-1.5 border-b border-white/10 px-4 py-2">
        <button
          type="button"
          data-testid="knowledge-tab-almanac"
          onClick={() => setTab('almanac')}
          className={`flex min-h-[44px] items-center justify-center rounded-xl border text-xs font-semibold transition-colors ${
            tab === 'almanac'
              ? 'border-[#7ab66e]/55 bg-[#7ab66e]/20 text-[#d2f5cb]'
              : 'border-white/10 bg-black/20 text-[#f3ead8]/70 hover:bg-white/5'
          }`}
        >
          Almanac
        </button>
        <button
          type="button"
          data-testid="knowledge-tab-sync"
          onClick={() => setTab('sync')}
          className={`flex min-h-[44px] items-center justify-center rounded-xl border text-xs font-semibold transition-colors ${
            tab === 'sync'
              ? 'border-[#6be5e8]/55 bg-[#6be5e8]/20 text-[#d2fbff]'
              : 'border-white/10 bg-black/20 text-[#f3ead8]/70 hover:bg-white/5'
          }`}
        >
          Import &amp; Sync
        </button>
      </div>

      <div className="thin-scroll flex-1 space-y-5 overflow-y-auto p-4">
        {tab === 'sync' ? (
          <SyncPanel
            customSeedCount={customSeeds.length}
            bestBotSummary={bestBotSummary}
            syncConfig={syncConfig}
            syncBusy={syncBusy}
            onImportSeeds={onImportSeeds}
            onSaveSyncUrl={onSaveSyncUrl}
            onClearSyncUrl={onClearSyncUrl}
            onPullSheets={onPullSheets}
            onPushSheets={onPushSheets}
            onExportBestBrain={onExportBestBrain}
            onImportBrainCheckpoint={onImportBrainCheckpoint}
            onFeedback={onFeedback}
          />
        ) : (
          <>
            {/* Synergy Recipes */}
            <div>
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#f6d178]">
                Synergy Construction Recipes
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {SYNERGY_RECIPES.map((recipe) => {
                  const sA = getSeedById(recipe.ingredients[0]);
                  const sB = getSeedById(recipe.ingredients[1]);
                  return (
                    <div
                      key={recipe.id}
                      className="rounded-2xl border border-white/10 bg-black/25 p-3"
                    >
                      <div className="mb-1 flex flex-wrap items-center gap-1 text-[10px] font-semibold">
                        <span style={{ color: sA.color }}>[{sA.name}]</span>
                        <span className="text-[#f3ead8]/50">+</span>
                        <span style={{ color: sB.color }}>[{sB.name}]</span>
                        <span className="text-[#f3ead8]/50">→</span>
                      </div>
                      <div className="text-xs font-semibold" style={{ color: recipe.color }}>
                        {recipe.name}
                      </div>
                      <p className="mt-1 text-[10px] leading-relaxed text-[#f3ead8]/70">
                        {recipe.auraDescription}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Active Plateau Structures */}
            <div>
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#9ef2f5]">
                Active Plateau Structures ({structures.length}/8)
              </h3>
              {structures.length === 0 ? (
                <p className="rounded-2xl bg-black/20 p-3 text-xs italic text-[#f3ead8]/60">
                  Creatures are foraging Knowledge Seeds. Once they combine matching pairs, Tier 1–3 landmarks will rise on the Central Moss Plateau.
                </p>
              ) : (
                <div className="space-y-2">
                  {structures.map((st) => {
                    const recipe = getRecipeByKind(st.kind);
                    const pct = Math.round((st.integrity / Math.max(1, st.maxIntegrity)) * 100);
                    return (
                      <div
                        key={st.id}
                        className="rounded-2xl border border-white/10 bg-black/25 p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold" style={{ color: recipe.color }}>
                            {recipe.shortName}
                          </span>
                          <span className="rounded-full bg-[#f6c768]/20 px-2 py-0.5 text-[10px] font-semibold text-[#f6d178]">
                            Tier {st.tier}
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-black/45">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(0, Math.min(100, pct))}%`,
                              backgroundColor: pct < 35 ? '#df8c8c' : recipe.color,
                            }}
                          />
                        </div>
                        <div className="mt-1 flex justify-between text-[10px] text-[#f3ead8]/60">
                          <span>Integrity {pct}%</span>
                          <span>Builder {st.builderLineageId}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Imported Custom Seeds Pool */}
            {customSeeds.length > 0 && (
              <div data-testid="custom-seeds-catalog">
                <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#9ef2f5]">
                  Imported Knowledge Seeds ({customSeeds.length})
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {customSeeds.map((seed) => {
                    const found = discoveredSet.has(seed.id);
                    const count = seedCounts[seed.id] ?? 0;
                    const color = seed.color ?? '#f4ca76';
                    return (
                      <div
                        key={seed.id}
                        className={`rounded-2xl border p-2.5 ${
                          found ? 'border-white/20 bg-black/30' : 'border-white/10 bg-black/20'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 truncate text-xs font-semibold" style={{ color }}>
                            <span
                              className="inline-block h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: color }}
                            />
                            <span className="truncate">{seed.label}</span>
                          </span>
                          <span className="shrink-0 font-mono text-[10px] text-[#f3ead8]/65">
                            ×{count} · {seed.weight.toFixed(1)}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-1 text-[9px] uppercase tracking-wide text-[#f3ead8]/55">
                          <span>{seed.category}</span>
                          <span>{seed.source}</span>
                        </div>
                        {seed.traits && seed.traits.length > 0 && (
                          <div className="mt-1 text-[9px] text-[#f3ead8]/65">
                            Traits: {seed.traits.join(', ')}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Starter Seeds Catalog */}
            <div>
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#f3ead8]/70">
                Starter Knowledge Seeds (10)
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {STARTER_SEEDS.map((seed) => {
                  const found = discoveredSet.has(seed.id);
                  const count = seedCounts[seed.id] ?? 0;
                  return (
                    <div
                      key={seed.id}
                      className={`rounded-2xl border p-2.5 ${
                        found ? 'border-white/20 bg-black/30' : 'border-white/10 bg-black/15 opacity-75'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: seed.color }}>
                          <span
                            className="inline-block h-2 w-2 rounded-full"
                            style={{ backgroundColor: seed.color }}
                          />
                          {seed.name}
                        </span>
                        <span className="font-mono text-[10px] text-[#f3ead8]/65">
                          ×{count}
                        </span>
                      </div>
                      <p className="mt-1 text-[10px] leading-snug text-[#f3ead8]/70">
                        {seed.description}
                      </p>
                      <div className="mt-1 text-[9px] uppercase tracking-wide text-[#f3ead8]/50">
                        Affinity: {seed.morphologyAffinity}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}

