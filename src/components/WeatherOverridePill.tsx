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

const MODES: Array<{ mode: WeatherOverrideMode; label: string; desc: string }> = [
  { mode: 'auto', label: 'Auto Live', desc: 'Open-Meteo live sync (30m cache)' },
  { mode: 'clear_sun', label: 'Clear Sun', desc: 'High irradiance, zero rain, clean air' },
  { mode: 'heavy_rain', label: 'Heavy Rain', desc: 'Fills basin, intense rain streaks' },
  { mode: 'high_pm25', label: 'High PM2.5', desc: 'Heavy haze & toxicity adaptation' },
  { mode: 'deep_night', label: 'Deep Night', desc: 'Twilight contrast & peak bioluminescence' },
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
      aria-label="Weather override controls"
      className="hud-glass fixed inset-x-3 bottom-[78px] z-30 mx-auto max-w-md rounded-3xl p-4 text-[#f3ead8]"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-sketch text-base font-semibold text-[#f6d178]">
            Atmosphere & Sandbox
          </h2>
          <p className="text-[11px] text-[#f3ead8]/70">
            {weather.locationLabel} • Source: {weather.source}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close weather panel"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/15 text-[#f3ead8]/80 hover:bg-white/10"
        >
          ✕
        </button>
      </div>

      <div className="mb-3 grid grid-cols-4 gap-1.5 rounded-2xl bg-black/25 p-2.5 text-center text-[11px]">
        <div>
          <div className="text-[#f3ead8]/55">Temp</div>
          <div className="font-semibold">{weather.temperatureC.toFixed(1)}°C</div>
        </div>
        <div>
          <div className="text-[#f3ead8]/55">Rain</div>
          <div className="font-semibold">{weather.precipitationMm.toFixed(1)} mm</div>
        </div>
        <div>
          <div className="text-[#f3ead8]/55">Wind</div>
          <div className="font-semibold">{weather.windSpeedKmh.toFixed(0)} km/h</div>
        </div>
        <div>
          <div className="text-[#f3ead8]/55">PM2.5</div>
          <div className="font-semibold text-[#f6c768]">{weather.pm25.toFixed(1)}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {MODES.map((m) => {
          const active = overrideMode === m.mode;
          return (
            <button
              key={m.mode}
              type="button"
              data-testid={`weather-mode-${m.mode}`}
              onClick={() => onSelectMode(m.mode)}
              aria-pressed={active}
              className={`flex min-h-[44px] flex-col items-start justify-center rounded-2xl border px-3 py-2 text-left transition active:scale-[0.98] ${
                active
                  ? 'border-[#f6c768]/80 bg-[#f6c768]/20 text-[#fff3d2]'
                  : 'border-white/10 bg-white/5 text-[#f3ead8]/85 hover:bg-white/10'
              }`}
            >
              <span className="text-xs font-semibold">{m.label}</span>
              <span className="text-[10px] leading-tight text-[#f3ead8]/65">{m.desc}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onUseMyLocation}
          disabled={locating}
          className="flex min-h-[44px] flex-1 items-center justify-center rounded-2xl border border-[#6be5e8]/40 bg-[#6be5e8]/15 px-3 text-xs font-medium text-[#b5f6f8] transition hover:bg-[#6be5e8]/25 disabled:opacity-60"
        >
          {locating ? 'Locating…' : 'Use My Location'}
        </button>
        <button
          type="button"
          onClick={onRefreshLive}
          className="flex min-h-[44px] items-center justify-center rounded-2xl border border-white/15 bg-white/5 px-4 text-xs font-medium text-[#f3ead8]/90 transition hover:bg-white/10"
        >
          Refresh
        </button>
      </div>
    </section>
  );
}
