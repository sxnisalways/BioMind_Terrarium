import type { WeatherData, WeatherOverrideMode } from '../engine/types';

interface WeatherOverridePillProps {
  weather: WeatherData;
  overrideMode: WeatherOverrideMode;
  onSelectMode: (mode: WeatherOverrideMode) => void;
  onUseMyLocation: () => void;
  onRefreshLive: () => void;
  onClose: () => void;
  locating: boolean;
}

const MODES: Array<{ mode: WeatherOverrideMode; label: string }> = [
  { mode: 'auto', label: 'อัตโนมัติ' },
  { mode: 'clear_sun', label: 'แดด' },
  { mode: 'heavy_rain', label: 'ฝน' },
  { mode: 'high_pm25', label: 'ฝุ่น' },
  { mode: 'deep_night', label: 'กลางคืน' },
];

export function WeatherOverridePill({
  weather,
  overrideMode,
  onSelectMode,
  onUseMyLocation,
  onRefreshLive,
  onClose,
  locating,
}: WeatherOverridePillProps) {
  return (
    <section
      data-testid="weather-override-panel"
      aria-label="แผงปรับสภาพอากาศ"
      className="hud-glass fixed inset-x-3 bottom-[78px] z-30 mx-auto max-w-md rounded-3xl p-4 text-[#f3ead8]"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-sketch text-base font-semibold text-[#f6d178]">
            อากาศ
          </h2>
          <p className="text-[11px] text-[#f3ead8]/65">
            {weather.locationLabel}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดแผงอากาศ"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/15 text-[#f3ead8]/80 hover:bg-white/10"
        >
          ✕
        </button>
      </div>

      <div className="mb-3 grid grid-cols-4 gap-1.5 rounded-2xl bg-black/25 p-2.5 text-center text-[11px]">
        <div>
          <div className="text-[#f3ead8]/55">อุณหภูมิ</div>
          <div className="font-semibold">{weather.temperatureC.toFixed(1)}°C</div>
        </div>
        <div>
          <div className="text-[#f3ead8]/55">ฝน</div>
          <div className="font-semibold">{weather.precipitationMm.toFixed(1)}</div>
        </div>
        <div>
          <div className="text-[#f3ead8]/55">ลม</div>
          <div className="font-semibold">{weather.windSpeedKmh.toFixed(0)}</div>
        </div>
        <div>
          <div className="text-[#f3ead8]/55">PM2.5</div>
          <div className="font-semibold text-[#f6c768]">{weather.pm25.toFixed(0)}</div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
        {MODES.map((m) => {
          const active = overrideMode === m.mode;
          return (
            <button
              key={m.mode}
              type="button"
              data-testid={`weather-mode-${m.mode}`}
              onClick={() => onSelectMode(m.mode)}
              aria-pressed={active}
              className={`flex min-h-[44px] items-center justify-center rounded-2xl border px-2 text-xs font-semibold transition active:scale-[0.98] ${
                active
                  ? 'border-[#f6c768]/80 bg-[#f6c768]/20 text-[#fff3d2]'
                  : 'border-white/10 bg-white/5 text-[#f3ead8]/85 hover:bg-white/10'
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={onUseMyLocation}
          disabled={locating}
          className="flex min-h-[44px] flex-1 items-center justify-center rounded-2xl border border-[#6be5e8]/40 bg-[#6be5e8]/15 px-3 text-xs font-medium text-[#b5f6f8] transition hover:bg-[#6be5e8]/25 disabled:opacity-60"
        >
          {locating ? 'กำลังหาพิกัด…' : 'ใช้ตำแหน่งฉัน'}
        </button>
        <button
          type="button"
          onClick={onRefreshLive}
          className="flex min-h-[44px] items-center justify-center rounded-2xl border border-white/15 bg-white/5 px-4 text-xs font-medium text-[#f3ead8]/90 transition hover:bg-white/10"
        >
          อัปเดต
        </button>
      </div>
    </section>
  );
}
