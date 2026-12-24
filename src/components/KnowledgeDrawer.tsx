import { useState } from 'react';
import { STARTER_SEEDS, SYNERGY_RECIPES, getRecipeByKind, getSeedById } from '../data/starterSeeds';
import { getStructureZoneAt, getStructureZoneLabelTh } from '../engine/ecoZones';
import type { BrainCheckpointV1 } from '../engine/neural';
import type { SheetsSyncConfig } from '../engine/sheetsSync';
import {
  MAX_STRUCTURES,
  type CustomKnowledgeSeed,
  type SeedId,
  type Structure,
} from '../engine/types';
import { SyncPanel } from './SyncPanel';

interface KnowledgeDrawerProps {
  discoveredSeeds: SeedId[];
  seedCounts: Record<SeedId, number>;
  customSeeds: CustomKnowledgeSeed[];
  structures: Structure[];
  globalBuffLevel?: number;
  filterBonus?: number;
  waterRetentionBonus?: number;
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
  globalBuffLevel = 0,
  filterBonus = 0,
  waterRetentionBonus = 0,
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
            คลังเมล็ด
          </h2>
          <p className="text-[11px] text-[#f3ead8]/65">
            {discoveredSeeds.length}/{totalPoolSize} เมล็ด • {structures.length}/{MAX_STRUCTURES} สิ่งปลูกสร้าง
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดคลังเมล็ด"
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
          เมล็ด &amp; สูตร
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
          นำเข้า &amp; ซิงค์
        </button>
      </div>

      <div className="thin-scroll flex-1 space-y-4 overflow-y-auto p-4">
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
              <h3 className="mb-2 text-[11px] font-semibold text-[#f6d178]">
                สูตรผสมสร้างสิ่งปลูกสร้าง
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {SYNERGY_RECIPES.map((recipe) => {
                  const sA = getSeedById(recipe.ingredients[0]);
                  const sB = getSeedById(recipe.ingredients[1]);
                  return (
                    <div
                      key={recipe.id}
                      className="rounded-2xl border border-white/10 bg-black/25 p-2.5"
                    >
                      <div className="mb-1 flex flex-wrap items-center gap-1 text-[10px] font-semibold">
                        <span style={{ color: sA.color }}>{sA.name}</span>
                        <span className="text-[#f3ead8]/50">+</span>
                        <span style={{ color: sB.color }}>{sB.name}</span>
                      </div>
                      <div className="text-xs font-semibold" style={{ color: recipe.color }}>
                        {recipe.shortName}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Active Global Ecosystem Buff Badge */}
            {globalBuffLevel > 0 && (
              <div
                data-testid="ecosystem-buff-badge"
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#f6c768]/35 bg-[#f6c768]/10 px-3 py-2 text-[11px] text-[#ffe6a6]"
              >
                <span className="font-semibold">บัฟนิเวศ Lv.{globalBuffLevel}</span>
                <span className="font-mono text-[10px] text-[#f3ead8]/85">
                  กรองฝุ่น +{Math.round(filterBonus * 100)}% • กักน้ำ +{Math.round(waterRetentionBonus * 100)}%
                </span>
              </div>
            )}

            {/* Active Multi-Zone Structures */}
            <div>
              <h3 className="mb-2 text-[11px] font-semibold text-[#9ef2f5]">
                สิ่งปลูกสร้าง ({structures.length}/{MAX_STRUCTURES})
              </h3>
              {structures.length === 0 ? (
                <p className="rounded-2xl bg-black/20 p-3 text-xs text-[#f3ead8]/55">
                  ยังไม่มีสิ่งปลูกสร้าง
                </p>
              ) : (
                <div className="space-y-2">
                  {structures.map((st) => {
                    const recipe = getRecipeByKind(st.kind);
                    const pct = Math.round((st.integrity / Math.max(1, st.maxIntegrity)) * 100);
                    const zoneLabel = getStructureZoneLabelTh(st.zone ?? getStructureZoneAt(st.x, st.y));
                    return (
                      <div
                        key={st.id}
                        className="rounded-2xl border border-white/10 bg-black/25 p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold" style={{ color: recipe.color }}>
                            {recipe.shortName}
                          </span>
                          <div className="flex items-center gap-1">
                            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-[#f3ead8]/75">
                              {zoneLabel}
                            </span>
                            <span className="rounded-full bg-[#f6c768]/20 px-2 py-0.5 text-[10px] font-semibold text-[#f6d178]">
                              {st.tier >= 4 ? 'ขั้น 4★' : `ขั้น ${st.tier}`}
                            </span>
                          </div>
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
                          <span>ความทนทาน {pct}%</span>
                          <span>{st.builderLineageId}</span>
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
                <h3 className="mb-2 text-[11px] font-semibold text-[#9ef2f5]">
                  เมล็ดนำเข้า ({customSeeds.length})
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
                            ×{count}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-1 text-[9px] text-[#f3ead8]/55">
                          <span>{seed.category}</span>
                          <span>w:{seed.weight.toFixed(1)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Starter Seeds Catalog */}
            <div>
              <h3 className="mb-2 text-[11px] font-semibold text-[#f3ead8]/75">
                เมล็ดพื้นฐาน (10)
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
                      <div className="mt-1 text-[9px] text-[#f3ead8]/55">
                        {seed.morphologyAffinity}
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

