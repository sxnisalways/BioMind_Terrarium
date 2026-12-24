import { useState } from 'react';
import { deriveMorphology } from '../engine/morphology';
import {
  MAX_ARCHIVE,
  MAX_BOTS,
  type Bot,
  type EcoZoneId,
  type LineageRecord,
} from '../engine/types';

interface LineageDrawerProps {
  activeBots: Bot[];
  archive: LineageRecord[];
  onInspectBot: (botId: string) => void;
  onClose: () => void;
}

const ZONE_TH: Record<EcoZoneId, string> = {
  sky: 'ท้องฟ้า',
  ledge: 'หน้าผา',
  plateau: 'ลานมอส',
  basin: 'บ่อน้ำ',
};

const REASON_TH: Record<LineageRecord['reason'], string> = {
  age: 'หมดอายุขัย',
  energy: 'พลังงานหมด',
  population_cap: 'หมุนเวียนรุ่น',
  archived: 'เก็บเข้าคลัง',
};

export function LineageDrawer({
  activeBots,
  archive,
  onInspectBot,
  onClose,
}: LineageDrawerProps) {
  const [tab, setTab] = useState<'active' | 'archive'>('active');

  return (
    <aside
      data-testid="lineage-drawer"
      aria-label="สายพันธุ์"
      className="hud-glass fixed inset-x-3 bottom-[78px] top-[128px] z-30 mx-auto flex max-w-lg flex-col overflow-hidden rounded-3xl text-[#f3ead8] sm:top-[76px]"
    >
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
        <div>
          <h2 className="font-sketch text-lg font-semibold text-[#9ef2f5]">
            สายพันธุ์
          </h2>
          <p className="text-[11px] text-[#f3ead8]/65">
            {activeBots.length}/{MAX_BOTS} ตัว • {archive.length}/{MAX_ARCHIVE} ประวัติ
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดหน้าต่างสายพันธุ์"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/15 text-[#f3ead8]/85 hover:bg-white/10"
        >
          ✕
        </button>
      </div>

      <div className="flex gap-2 border-b border-white/10 px-4 py-2">
        <button
          type="button"
          onClick={() => setTab('active')}
          className={`flex min-h-[44px] flex-1 items-center justify-center rounded-2xl text-xs font-semibold transition ${
            tab === 'active'
              ? 'bg-[#6be5e8]/25 text-[#b5f6f8]'
              : 'bg-white/5 text-[#f3ead8]/70 hover:bg-white/10'
          }`}
        >
          กำลังอยู่ ({activeBots.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('archive')}
          className={`flex min-h-[44px] flex-1 items-center justify-center rounded-2xl text-xs font-semibold transition ${
            tab === 'archive'
              ? 'bg-[#f6c768]/25 text-[#ffe6a6]'
              : 'bg-white/5 text-[#f3ead8]/70 hover:bg-white/10'
          }`}
        >
          ประวัติ ({archive.length})
        </button>
      </div>

      <div className="thin-scroll flex-1 space-y-2 overflow-y-auto p-4">
        {tab === 'active' ? (
          activeBots.map((bot) => {
            const morph = deriveMorphology(bot);
            return (
              <button
                key={bot.id}
                type="button"
                onClick={() => onInspectBot(bot.id)}
                className="flex min-h-[56px] w-full items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/25 px-3 py-2 text-left transition hover:border-[#6be5e8]/45 hover:bg-black/35"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-sketch text-sm font-semibold text-[#f3ead8]">
                      {bot.lineageId}
                    </span>
                    <span className="text-[10px] text-[#f3ead8]/60">
                      {ZONE_TH[bot.zone]}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[10px] text-[#b7e8ad]/80">
                    {bot.thoughtText ?? morph.activeSkills.join(' • ')}
                  </div>
                </div>
                <div className="shrink-0 text-right font-mono text-[10px]">
                  <div className="text-[#f6d178]">ฟิต {bot.fitness.toFixed(0)}</div>
                  <div className="text-[#f3ead8]/65">
                    {Math.round((bot.energy / Math.max(1, bot.maxEnergy)) * 100)}%
                  </div>
                </div>
              </button>
            );
          })
        ) : archive.length === 0 ? (
          <p className="rounded-2xl bg-black/20 p-4 text-center text-xs text-[#f3ead8]/55">
            ยังไม่มีประวัติสายพันธุ์
          </p>
        ) : (
          archive.map((rec, idx) => (
            <div
              key={`${rec.id}-${idx}`}
              className="rounded-2xl border border-white/10 bg-black/25 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-sketch text-sm font-semibold text-[#f6d178]">
                  {rec.lineageId}
                </span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-[#f3ead8]/75">
                  {REASON_TH[rec.reason] ?? rec.reason}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-[#f3ead8]/70">
                <span>ฟิต {rec.fitness.toFixed(0)}</span>
                <span>• {Math.floor(rec.survivalSec)}วิ</span>
                <span>• เมล็ด {rec.seedCountTotal}</span>
                <span>• สร้าง {rec.structureWork}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
