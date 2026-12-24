import { useState } from 'react';
import {
  EVENT_CATEGORY_LABELS_TH,
  computeBaselineDeltas,
  filterEventLog,
} from '../engine/eventLog';
import {
  MAX_STRUCTURES,
  type BaselineSnapshot,
  type EventCategory,
  type TerrariumEventEntry,
  type TerrariumState,
} from '../engine/types';

interface TimelineDrawerProps {
  state: TerrariumState;
  events: TerrariumEventEntry[];
  baseline: BaselineSnapshot;
  exportBusy: boolean;
  onExportShareCard: () => void;
  onClose: () => void;
}

const FILTER_OPTIONS: Array<'all' | EventCategory> = [
  'all',
  'evolution',
  'structure',
  'weather',
  'knowledge',
];

const CATEGORY_DOT: Record<EventCategory, string> = {
  evolution: '#f6d178',
  structure: '#9ef2f5',
  weather: '#7ab6ff',
  knowledge: '#b7e8ad',
};

function formatDelta(val: number): string {
  if (val > 0) return `+${val}`;
  if (val < 0) return `${val}`;
  return '0';
}

function formatDayLabel(iso: string): string {
  try {
    return new Intl.DateTimeFormat('th-TH', {
      day: 'numeric',
      month: 'short',
      year: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function TimelineDrawer({
  state,
  events,
  baseline,
  exportBusy,
  onExportShareCard,
  onClose,
}: TimelineDrawerProps) {
  const [filter, setFilter] = useState<'all' | EventCategory>('all');
  const filtered = filterEventLog(events, filter);
  const deltas = computeBaselineDeltas(baseline, state);

  const comparisonRows = [
    {
      label: 'รุ่นสูงสุด',
      start: `${baseline.generation}`,
      now: `${state.maxGeneration}`,
      delta: deltas.generation,
    },
    {
      label: 'บอทที่อยู่',
      start: `${baseline.activeBots}`,
      now: `${state.bots.length}`,
      delta: deltas.activeBots,
    },
    {
      label: `สิ่งก่อสร้าง (/${MAX_STRUCTURES})`,
      start: `${baseline.structuresCount}`,
      now: `${state.structures.length}`,
      delta: deltas.structuresCount,
    },
    {
      label: 'เมล็ดที่ค้นพบ',
      start: `${baseline.discoveredSeedsCount}`,
      now: `${state.discoveredSeeds.length}`,
      delta: deltas.discoveredSeedsCount,
    },
    {
      label: 'Fitness สูงสุด',
      start: `${Math.round(baseline.bestFitness)}`,
      now: `${Math.round(state.bestHistoricalFitness)}`,
      delta: deltas.bestFitness,
    },
    {
      label: 'บัฟระบบนิเวศ',
      start: `Lv.${baseline.globalBuffLevel}`,
      now: `Lv.${state.globalBuffLevel ?? 0}`,
      delta: deltas.globalBuffLevel,
    },
  ];

  return (
    <aside
      data-testid="timeline-drawer"
      aria-label="ไทม์ไลน์เหตุการณ์"
      className="hud-glass fixed inset-x-3 bottom-[78px] top-[128px] z-30 mx-auto flex max-w-lg flex-col overflow-hidden rounded-3xl text-[#f3ead8] sm:top-[76px]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="font-sketch text-lg font-semibold text-[#f6d178]">
            ไทม์ไลน์ &amp; บันทึกโดม
          </h2>
          <p className="text-[11px] text-[#f3ead8]/65">
            บันทึกเหตุการณ์ล่าสุด {events.length}/50 รายการ
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            data-testid="export-share-card-btn"
            onClick={onExportShareCard}
            disabled={exportBusy}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#f6d178]/50 bg-[#f6c768]/20 px-3 text-[11px] font-semibold text-[#ffe8a8] transition hover:bg-[#f6c768]/30 active:scale-95 disabled:opacity-50"
          >
            {exportBusy ? 'กำลังสร้าง…' : 'บันทึกการ์ด 9:16'}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างไทม์ไลน์"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/15 text-[#f3ead8]/85 hover:bg-white/10"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="thin-scroll flex-1 space-y-3 overflow-y-auto p-3.5">
        {/* Day 1 vs. Today Evolution Comparison Card */}
        <section
          data-testid="day1-vs-today-card"
          className="rounded-2xl border border-[#f6d178]/30 bg-black/30 p-3"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#ffe6a6]">
              วันแรก vs. วันนี้
            </h3>
            <span className="text-[10px] text-[#f3ead8]/60">
              เริ่มบันทึก {formatDayLabel(baseline.createdAtIso)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {comparisonRows.map((row) => (
              <div
                key={row.label}
                className="rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2"
              >
                <div className="truncate text-[10px] text-[#f3ead8]/65">
                  {row.label}
                </div>
                <div className="mt-0.5 flex items-baseline justify-between gap-1 font-mono text-[11px]">
                  <span className="text-[#f3ead8]/55">{row.start}</span>
                  <span className="text-[#f3ead8]/40">→</span>
                  <span className="font-bold text-[#fff8e7]">{row.now}</span>
                </div>
                <div
                  className={`text-right font-mono text-[10px] ${
                    row.delta > 0
                      ? 'text-[#b7e8ad]'
                      : row.delta < 0
                        ? 'text-[#f2a6a6]'
                        : 'text-[#f3ead8]/45'
                  }`}
                >
                  {formatDelta(row.delta)}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Thai Filter Pills (>= 44px height) */}
        <div
          className="flex flex-wrap gap-1.5"
          role="group"
          aria-label="กรองเหตุการณ์"
        >
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt;
            return (
              <button
                key={opt}
                type="button"
                data-testid={`timeline-filter-${opt}`}
                onClick={() => setFilter(opt)}
                aria-pressed={active}
                className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl px-3 text-[11px] font-semibold transition active:scale-95 ${
                  active
                    ? 'bg-[#f6c768]/90 text-[#1c2331]'
                    : 'border border-white/10 bg-white/5 text-[#f3ead8]/80 hover:bg-white/10'
                }`}
              >
                {EVENT_CATEGORY_LABELS_TH[opt]}
              </button>
            );
          })}
        </div>

        {/* Timeline Rows */}
        {filtered.length === 0 ? (
          <p className="rounded-2xl bg-black/20 p-4 text-center text-xs text-[#f3ead8]/55">
            ยังไม่มีเหตุการณ์ในหมวดนี้
          </p>
        ) : (
          <ul className="space-y-2" data-testid="timeline-event-list">
            {filtered.map((evt) => (
              <li
                key={evt.id}
                className="flex items-start gap-2.5 rounded-2xl border border-white/10 bg-black/25 px-3 py-2.5"
              >
                <span
                  className="mt-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: CATEGORY_DOT[evt.category] }}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#f3ead8]/60">
                    <span className="font-mono text-[#f3ead8]/80">{evt.hhmm}</span>
                    <span>•</span>
                    <span>{EVENT_CATEGORY_LABELS_TH[evt.category]}</span>
                    {evt.isOffline && (
                      <span className="rounded-full bg-[#6ec4de]/20 px-1.5 py-0.5 text-[9px] text-[#9ee0f5]">
                        ระหว่างไม่อยู่
                      </span>
                    )}
                    {evt.isMilestone && (
                      <span className="rounded-full bg-[#f6d178]/20 px-1.5 py-0.5 text-[9px] font-semibold text-[#ffe8a8]">
                        Milestone
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 break-words text-xs text-[#fff8e7]">
                    {evt.textTh}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
