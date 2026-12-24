import {
  MAX_BOTS,
  MAX_STRUCTURES,
  type SimSpeed,
  type WeatherData,
  type WeatherOverrideMode,
} from '../engine/types';

interface HudBarProps {
  weather: WeatherData;
  speed: SimSpeed;
  maxGeneration: number;
  activeBots: number;
  structureCount: number;
  audioEnabled: boolean;
  activePanel: 'weather' | 'knowledge' | 'lineage' | 'timeline' | null;
  onChangeSpeed: (speed: SimSpeed) => void;
  onTogglePanel: (panel: 'weather' | 'knowledge' | 'lineage' | 'timeline') => void;
  onToggleAudio: () => void;
  onRecenter: () => void;
  onOpenReset: () => void;
}

const SPEED_OPTIONS: Array<{ value: SimSpeed; label: string; aria: string }> = [
  { value: 0, label: 'หยุด', aria: 'หยุดเวลาชั่วคราว' },
  { value: 1, label: '1x', aria: 'ความเร็ว 1x' },
  { value: 4, label: '4x', aria: 'ความเร็ว 4x' },
  { value: 10, label: '10x', aria: 'ความเร็ว 10x' },
];

const WEATHER_MODE_TH: Record<WeatherOverrideMode, string> = {
  auto: 'อัตโนมัติ',
  clear_sun: 'แดด',
  heavy_rain: 'ฝน',
  high_pm25: 'ฝุ่น',
  deep_night: 'กลางคืน',
};

export function HudBar({
  weather,
  speed,
  maxGeneration,
  activeBots,
  structureCount,
  audioEnabled,
  activePanel,
  onChangeSpeed,
  onTogglePanel,
  onToggleAudio,
  onRecenter,
  onOpenReset,
}: HudBarProps) {
  return (
    <>
      {/* Top Ambient HUD Strip */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 safe-top safe-x">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
          <div className="pointer-events-auto flex min-w-0 flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="weather-pill-btn"
              onClick={() => onTogglePanel('weather')}
              aria-label="เปิดแผงอากาศ"
              className={`hud-glass flex min-h-[44px] min-w-[44px] items-center gap-1.5 rounded-2xl px-3 text-xs font-medium text-[#f3ead8] transition active:scale-95 ${
                activePanel === 'weather' ? 'border-[#f6c768]/70 bg-[#2a384f]/90' : ''
              }`}
            >
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                style={{
                  backgroundColor:
                    weather.mode === 'deep_night'
                      ? '#a8c8f5'
                      : weather.mode === 'heavy_rain'
                        ? '#6ec4de'
                        : weather.mode === 'high_pm25'
                          ? '#d89b6a'
                          : '#f6c768',
                }}
              />
              <span className="whitespace-nowrap">
                {Math.round(weather.temperatureC)}°C
              </span>
              <span className="text-[#f3ead8]/40">•</span>
              <span className="whitespace-nowrap">
                PM2.5 {Math.round(weather.pm25)}
              </span>
              <span className="hidden text-[#f3ead8]/40 sm:inline">•</span>
              <span className="hidden whitespace-nowrap text-[#f6d178] sm:inline">
                {WEATHER_MODE_TH[weather.mode]}
              </span>
            </button>

            <div className="hud-glass flex min-h-[44px] items-center gap-2 rounded-2xl px-3 text-[11px] font-medium text-[#f3ead8]/90">
              <span className="font-sketch text-[#f6d178]">รุ่น {maxGeneration}</span>
              <span className="text-[#f3ead8]/35">|</span>
              <span>{activeBots}/{MAX_BOTS}</span>
              <span className="text-[#f3ead8]/35">|</span>
              <span>{structureCount}/{MAX_STRUCTURES}</span>
            </div>
          </div>

          <div
            className="pointer-events-auto hud-glass flex items-center gap-1 rounded-2xl p-1"
            role="group"
            aria-label="ควบคุมความเร็ว"
          >
            {SPEED_OPTIONS.map((opt) => {
              const active = speed === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  data-testid={`speed-btn-${opt.value}`}
                  onClick={() => onChangeSpeed(opt.value)}
                  aria-label={opt.aria}
                  aria-pressed={active}
                  className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl px-2 text-xs font-semibold transition active:scale-95 ${
                    active
                      ? 'bg-[#f6c768]/90 text-[#1c2331]'
                      : 'text-[#f3ead8]/85 hover:bg-white/10'
                  }`}
                >
                  {opt.value === 0 ? (
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <rect x="6" y="5" width="4" height="14" rx="1" />
                      <rect x="14" y="5" width="4" height="14" rx="1" />
                    </svg>
                  ) : (
                    opt.label
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Bottom Floating Ergonomic Dock (all buttons >= 44x44px) */}
      <nav
        aria-label="เมนูควบคุม"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center safe-bottom safe-x"
      >
        <div className="pointer-events-auto hud-glass flex items-center gap-1 rounded-3xl p-1.5 sm:gap-1.5">
          <button
            type="button"
            data-testid="dock-weather-btn"
            onClick={() => onTogglePanel('weather')}
            aria-label="อากาศ"
            aria-pressed={activePanel === 'weather'}
            className={`flex min-h-[44px] min-w-[44px] flex-col items-center justify-center rounded-2xl px-1.5 text-[10px] font-medium transition active:scale-95 sm:px-2 ${
              activePanel === 'weather'
                ? 'bg-[#f6c768]/25 text-[#f6d178]'
                : 'text-[#f3ead8]/85 hover:bg-white/10'
            }`}
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
            </svg>
            <span className="mt-0.5 hidden sm:block">อากาศ</span>
          </button>

          <button
            type="button"
            data-testid="dock-knowledge-btn"
            onClick={() => onTogglePanel('knowledge')}
            aria-label="เมล็ดและซิงค์"
            aria-pressed={activePanel === 'knowledge'}
            className={`flex min-h-[44px] min-w-[44px] flex-col items-center justify-center rounded-2xl px-1.5 text-[10px] font-medium transition active:scale-95 sm:px-2 ${
              activePanel === 'knowledge'
                ? 'bg-[#7ab66e]/30 text-[#b7e8ad]'
                : 'text-[#f3ead8]/85 hover:bg-white/10'
            }`}
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
              <path d="M9 7h7M9 11h5" />
            </svg>
            <span className="mt-0.5 hidden sm:block">เมล็ด</span>
          </button>

          <button
            type="button"
            data-testid="dock-lineage-btn"
            onClick={() => onTogglePanel('lineage')}
            aria-label="สายพันธุ์"
            aria-pressed={activePanel === 'lineage'}
            className={`flex min-h-[44px] min-w-[44px] flex-col items-center justify-center rounded-2xl px-1.5 text-[10px] font-medium transition active:scale-95 sm:px-2 ${
              activePanel === 'lineage'
                ? 'bg-[#6be5e8]/25 text-[#9ef2f5]'
                : 'text-[#f3ead8]/85 hover:bg-white/10'
            }`}
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="12" cy="11" r="6" />
              <circle cx="10" cy="10" r="0.8" fill="currentColor" />
              <circle cx="14" cy="10" r="0.8" fill="currentColor" />
              <path d="M9 17v2M15 17v2M8 5l-2-2M16 5l2-2" />
            </svg>
            <span className="mt-0.5 hidden sm:block">สายพันธุ์</span>
          </button>

          <button
            type="button"
            data-testid="dock-timeline-btn"
            onClick={() => onTogglePanel('timeline')}
            aria-label="ไทม์ไลน์"
            aria-pressed={activePanel === 'timeline'}
            className={`flex min-h-[44px] min-w-[44px] flex-col items-center justify-center rounded-2xl px-1.5 text-[10px] font-medium transition active:scale-95 sm:px-2 ${
              activePanel === 'timeline'
                ? 'bg-[#f6c768]/25 text-[#ffe6a6]'
                : 'text-[#f3ead8]/85 hover:bg-white/10'
            }`}
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="12" cy="12" r="8" />
              <path d="M12 8v4l2.8 1.8" />
            </svg>
            <span className="mt-0.5 hidden sm:block">ไทม์ไลน์</span>
          </button>

          <button
            type="button"
            data-testid="dock-audio-btn"
            onClick={onToggleAudio}
            aria-label={audioEnabled ? 'ปิดเสียง' : 'เปิดเสียง'}
            aria-pressed={audioEnabled}
            className={`flex min-h-[44px] min-w-[44px] flex-col items-center justify-center rounded-2xl px-2 text-[10px] font-medium transition active:scale-95 ${
              audioEnabled
                ? 'bg-[#6ec4de]/25 text-[#9ee0f5]'
                : 'text-[#f3ead8]/75 hover:bg-white/10'
            }`}
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              {audioEnabled ? (
                <path d="M15.5 8.5a5 5 0 0 1 0 7M18.8 5.2a9.5 9.5 0 0 1 0 13.6" />
              ) : (
                <path d="M16 9l5 6M21 9l-5 6" />
              )}
            </svg>
            <span className="mt-0.5 hidden sm:block">{audioEnabled ? 'เสียง' : 'ปิดเสียง'}</span>
          </button>

          <button
            type="button"
            data-testid="dock-recenter-btn"
            onClick={onRecenter}
            aria-label="จัดมุมกล้อง"
            className="flex min-h-[44px] min-w-[44px] flex-col items-center justify-center rounded-2xl px-2 text-[10px] font-medium text-[#f3ead8]/85 transition hover:bg-white/10 active:scale-95"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="12" cy="12" r="7" />
              <circle cx="12" cy="12" r="1.6" fill="currentColor" />
              <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
            </svg>
            <span className="mt-0.5 hidden sm:block">กึ่งกลาง</span>
          </button>

          <button
            type="button"
            data-testid="dock-reset-btn"
            onClick={onOpenReset}
            aria-label="รีเซ็ตโลก"
            className="flex min-h-[44px] min-w-[44px] flex-col items-center justify-center rounded-2xl px-2 text-[10px] font-medium text-[#df9a9a] transition hover:bg-[#df8c8c]/15 active:scale-95"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
            <span className="mt-0.5 hidden sm:block">รีเซ็ต</span>
          </button>
        </div>
      </nav>
    </>
  );
}
