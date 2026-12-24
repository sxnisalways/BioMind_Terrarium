import { EVENT_CATEGORY_LABELS_TH } from '../engine/eventLog';
import type { AwayDigestSummary, EventCategory } from '../engine/types';

interface AwayDigestCardProps {
  digest: AwayDigestSummary;
  onDismiss: () => void;
  onOpenTimeline?: () => void;
}

const CATEGORY_DOT: Record<EventCategory, string> = {
  evolution: '#f6d178',
  structure: '#9ef2f5',
  weather: '#7ab6ff',
  knowledge: '#b7e8ad',
};

export function AwayDigestCard({
  digest,
  onDismiss,
  onOpenTimeline,
}: AwayDigestCardProps) {
  return (
    <div
      data-testid="away-digest-card"
      role="dialog"
      aria-modal="true"
      aria-labelledby="away-digest-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#0d1320]/60 p-4 backdrop-blur-sm"
    >
      <div className="hud-glass w-full max-w-md overflow-hidden rounded-3xl border border-[#f6d178]/40 text-[#f3ead8] shadow-2xl">
        <div className="border-b border-white/10 bg-gradient-to-r from-[#233247]/80 to-[#2b2936]/80 px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold tracking-wide text-[#f6d178]">
                สรุปเหตุการณ์ • {digest.durationTh}
              </p>
              <h2
                id="away-digest-title"
                className="font-sketch mt-0.5 text-xl font-bold text-[#fff6e2]"
              >
                ระหว่างที่คุณไม่อยู่…
              </h2>
            </div>
            {digest.hasMilestone && (
              <span className="shrink-0 rounded-full border border-[#f6d178]/60 bg-[#f6d178]/20 px-2.5 py-1 text-[10px] font-semibold text-[#ffe8a8]">
                เหตุการณ์สำคัญ
              </span>
            )}
          </div>
        </div>

        <div className="space-y-4 p-5">
          {/* Compact summary counters */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl border border-white/10 bg-black/25 px-2 py-2.5">
              <div className="text-[10px] text-[#f3ead8]/65">รุ่นเพิ่ม</div>
              <div className="mt-0.5 font-mono text-base font-bold text-[#f6d178]">
                +{digest.generationDelta}
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/25 px-2 py-2.5">
              <div className="text-[10px] text-[#f3ead8]/65">โครงสร้าง/อัป</div>
              <div className="mt-0.5 font-mono text-base font-bold text-[#9ef2f5]">
                +{digest.structuresBuiltDelta + digest.structuresUpgradedDelta}
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/25 px-2 py-2.5">
              <div className="text-[10px] text-[#f3ead8]/65">เมล็ดใหม่</div>
              <div className="mt-0.5 font-mono text-base font-bold text-[#b7e8ad]">
                +{digest.newSeedsCount}
              </div>
            </div>
          </div>

          {/* Highlighted Thai events (up to 5) */}
          <div className="space-y-2">
            {digest.highlights.map((evt) => (
              <div
                key={evt.id}
                className="flex items-start gap-2.5 rounded-2xl border border-white/10 bg-black/25 px-3 py-2 text-xs"
              >
                <span
                  className="mt-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: CATEGORY_DOT[evt.category] }}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-[10px] text-[#f3ead8]/60">
                    <span className="font-mono">{evt.hhmm}</span>
                    <span>•</span>
                    <span>{EVENT_CATEGORY_LABELS_TH[evt.category]}</span>
                    {evt.isMilestone && (
                      <span className="rounded-full bg-[#f6d178]/20 px-1.5 py-0.5 text-[9px] font-semibold text-[#ffe8a8]">
                        Milestone
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 break-words text-[#fff8e7]">{evt.textTh}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Actions >= 44x44px */}
          <div className="flex items-center gap-2 pt-1">
            {onOpenTimeline && (
              <button
                type="button"
                data-testid="away-digest-timeline-btn"
                onClick={() => {
                  onDismiss();
                  onOpenTimeline();
                }}
                className="flex min-h-[44px] min-w-[44px] flex-1 items-center justify-center rounded-2xl border border-white/20 bg-white/10 px-4 text-xs font-semibold text-[#f3ead8] transition hover:bg-white/15 active:scale-95"
              >
                ดูไทม์ไลน์
              </button>
            )}
            <button
              type="button"
              data-testid="away-digest-dismiss-btn"
              onClick={onDismiss}
              className="flex min-h-[44px] min-w-[44px] flex-1 items-center justify-center rounded-2xl bg-[#f6c768] px-4 text-sm font-bold text-[#1c2331] transition hover:bg-[#fbd47f] active:scale-95"
            >
              รับทราบ
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
