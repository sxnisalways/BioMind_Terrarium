import type { WeatherData, WeatherOverrideMode } from './types';

export const DEFAULT_LAT = 13.3611;
export const DEFAULT_LON = 100.9847;
export const DEFAULT_LOCATION_LABEL = 'Chon Buri, TH';

export const WEATHER_CACHE_KEY = 'biomind_weather_cache';
export const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface WeatherCoords {
  latitude: number;
  longitude: number;
  locationLabel?: string;
}

interface CachedWeatherRecord {
  savedAtMs: number;
  data: WeatherData;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Compute continuous solar phase in [0, 1):
 * 0.0 = midnight, 0.25 = sunrise, 0.5 = solar noon, 0.75 = sunset.
 */
export function computeSolarPhase(nowMs = Date.now()): number {
  const date = new Date(nowMs);
  const hours = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
  return ((hours % 24) + 24) % 24 / 24;
}

export function createFallbackWeather(
  coords?: WeatherCoords,
  nowMs = Date.now(),
): WeatherData {
  const solarPhase = computeSolarPhase(nowMs);
  const isDay = solarPhase >= 0.24 && solarPhase <= 0.78;
  return {
    temperatureC: isDay ? 30.2 : 26.4,
    precipitationMm: 0.2,
    windSpeedKmh: 9.5,
    cloudCoverPct: 38,
    isDay,
    pm25: 18.0,
    solarPhase,
    source: 'fallback',
    locationLabel: coords?.locationLabel ?? DEFAULT_LOCATION_LABEL,
    latitude: coords?.latitude ?? DEFAULT_LAT,
    longitude: coords?.longitude ?? DEFAULT_LON,
    fetchedAtMs: nowMs,
    mode: 'auto',
  };
}

export function readWeatherCache(
  storage: StorageLike | null = getDefaultStorage(),
  nowMs = Date.now(),
): { data: WeatherData; fresh: boolean } | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedWeatherRecord>;
    if (!parsed || typeof parsed.savedAtMs !== 'number' || !parsed.data) {
      return null;
    }
    const d = parsed.data;
    if (
      typeof d.temperatureC !== 'number' ||
      typeof d.precipitationMm !== 'number' ||
      typeof d.windSpeedKmh !== 'number' ||
      typeof d.cloudCoverPct !== 'number' ||
      typeof d.pm25 !== 'number'
    ) {
      return null;
    }
    const ageMs = Math.max(0, nowMs - parsed.savedAtMs);
    const fresh = ageMs < WEATHER_CACHE_TTL_MS;
    return {
      fresh,
      data: {
        ...d,
        solarPhase: computeSolarPhase(nowMs),
        source: fresh ? 'cache' : 'fallback',
        mode: 'auto',
      },
    };
  } catch {
    return null;
  }
}

export function writeWeatherCache(
  data: WeatherData,
  storage: StorageLike | null = getDefaultStorage(),
  nowMs = Date.now(),
): void {
  if (!storage) return;
  try {
    const record: CachedWeatherRecord = { savedAtMs: nowMs, data };
    storage.setItem(WEATHER_CACHE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota errors in headless or private mode.
  }
}

export function buildForecastUrl(latitude: number, longitude: number): string {
  return `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(String(latitude))}&longitude=${encodeURIComponent(String(longitude))}&current=temperature_2m,precipitation,wind_speed_10m,cloud_cover,is_day`;
}

export function buildAirQualityUrl(latitude: number, longitude: number): string {
  return `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${encodeURIComponent(String(latitude))}&longitude=${encodeURIComponent(String(longitude))}&current=pm2_5`;
}

export async function fetchWeatherWithCache(
  coords?: WeatherCoords,
  options?: {
    storage?: StorageLike | null;
    fetchImpl?: typeof fetch;
    nowMs?: number;
    forceRefresh?: boolean;
    timeoutMs?: number;
  },
): Promise<WeatherData> {
  const latitude = coords?.latitude ?? DEFAULT_LAT;
  const longitude = coords?.longitude ?? DEFAULT_LON;
  const locationLabel = coords?.locationLabel ?? DEFAULT_LOCATION_LABEL;
  const storage = options?.storage !== undefined ? options.storage : getDefaultStorage();
  const nowMs = options?.nowMs ?? Date.now();
  const cached = readWeatherCache(storage, nowMs);

  const sameLocation =
    cached &&
    Math.abs(cached.data.latitude - latitude) < 0.08 &&
    Math.abs(cached.data.longitude - longitude) < 0.08;

  if (!options?.forceRefresh && cached?.fresh && sameLocation) {
    return cached.data;
  }

  const fetchImpl =
    options?.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!fetchImpl) {
    return cached?.data ?? createFallbackWeather({ latitude, longitude, locationLabel }, nowMs);
  }

  const timeoutMs = options?.timeoutMs ?? 6000;
  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller !== null ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const [forecastRes, aqRes] = await Promise.all([
      fetchImpl(buildForecastUrl(latitude, longitude), {
        signal: controller?.signal,
      }),
      fetchImpl(buildAirQualityUrl(latitude, longitude), {
        signal: controller?.signal,
      }),
    ]);

    if (!forecastRes.ok) {
      throw new Error(`Forecast HTTP ${forecastRes.status}`);
    }
    const forecastJson = (await forecastRes.json()) as {
      current?: {
        temperature_2m?: number;
        precipitation?: number;
        wind_speed_10m?: number;
        cloud_cover?: number;
        is_day?: number;
      };
    };

    let pm25 = cached?.data.pm25 ?? 16.0;
    if (aqRes.ok) {
      const aqJson = (await aqRes.json()) as {
        current?: { pm2_5?: number };
      };
      if (typeof aqJson.current?.pm2_5 === 'number' && Number.isFinite(aqJson.current.pm2_5)) {
        pm25 = aqJson.current.pm2_5;
      }
    }

    const cur = forecastJson.current;
    const weather: WeatherData = {
      temperatureC:
        typeof cur?.temperature_2m === 'number' ? cur.temperature_2m : 29.5,
      precipitationMm:
        typeof cur?.precipitation === 'number' ? Math.max(0, cur.precipitation) : 0,
      windSpeedKmh:
        typeof cur?.wind_speed_10m === 'number' ? Math.max(0, cur.wind_speed_10m) : 8,
      cloudCoverPct:
        typeof cur?.cloud_cover === 'number'
          ? Math.max(0, Math.min(100, cur.cloud_cover))
          : 30,
      isDay: typeof cur?.is_day === 'number' ? cur.is_day === 1 : true,
      pm25: Math.max(0, pm25),
      solarPhase: computeSolarPhase(nowMs),
      source: 'open-meteo',
      locationLabel,
      latitude,
      longitude,
      fetchedAtMs: nowMs,
      mode: 'auto',
    };

    writeWeatherCache(weather, storage, nowMs);
    return weather;
  } catch {
    if (cached?.data) {
      return {
        ...cached.data,
        source: 'cache',
      };
    }
    return createFallbackWeather({ latitude, longitude, locationLabel }, nowMs);
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

export function resolveEffectiveWeather(
  baseWeather: WeatherData,
  overrideMode: WeatherOverrideMode,
  nowMs = Date.now(),
): WeatherData {
  switch (overrideMode) {
    case 'clear_sun':
      return {
        ...baseWeather,
        temperatureC: 31.0,
        precipitationMm: 0.0,
        windSpeedKmh: 5.5,
        cloudCoverPct: 8,
        isDay: true,
        pm25: 4.0,
        solarPhase: 0.5,
        source: 'override',
        mode: 'clear_sun',
      };
    case 'heavy_rain':
      return {
        ...baseWeather,
        temperatureC: 24.0,
        precipitationMm: 14.5,
        windSpeedKmh: 28.0,
        cloudCoverPct: 96,
        isDay: true,
        pm25: 7.0,
        solarPhase: 0.42,
        source: 'override',
        mode: 'heavy_rain',
      };
    case 'high_pm25':
      return {
        ...baseWeather,
        temperatureC: 34.5,
        precipitationMm: 0.0,
        windSpeedKmh: 3.5,
        cloudCoverPct: 68,
        isDay: true,
        pm25: 132.0,
        solarPhase: 0.62,
        source: 'override',
        mode: 'high_pm25',
      };
    case 'deep_night':
      return {
        ...baseWeather,
        temperatureC: 21.0,
        precipitationMm: 0.0,
        windSpeedKmh: 6.5,
        cloudCoverPct: 14,
        isDay: false,
        pm25: 10.0,
        solarPhase: 0.04,
        source: 'override',
        mode: 'deep_night',
      };
    case 'auto':
    default:
      return {
        ...baseWeather,
        solarPhase:
          baseWeather.source === 'override'
            ? computeSolarPhase(nowMs)
            : baseWeather.solarPhase,
        mode: 'auto',
      };
  }
}

export function getWeatherModeLabel(mode: WeatherOverrideMode): string {
  switch (mode) {
    case 'auto':
      return 'Auto Live';
    case 'clear_sun':
      return 'Clear Sun';
    case 'heavy_rain':
      return 'Heavy Rain';
    case 'high_pm25':
      return 'High PM2.5';
    case 'deep_night':
      return 'Deep Night';
  }
}

export function requestBrowserGeolocation(): Promise<WeatherCoords> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation unavailable'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: Number(pos.coords.latitude.toFixed(4)),
          longitude: Number(pos.coords.longitude.toFixed(4)),
          locationLabel: `GPS ${pos.coords.latitude.toFixed(2)}, ${pos.coords.longitude.toFixed(2)}`,
        });
      },
      (err) => {
        reject(new Error(err.message || 'Location permission denied'));
      },
      { timeout: 8000, maximumAge: 600_000 },
    );
  });
}
