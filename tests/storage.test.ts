import { describe, expect, it, vi } from 'vitest';
import { createInitialState, createStructure } from '../src/engine/simulation';
import {
  STORAGE_KEY,
  clearTerrarium,
  loadTerrarium,
  saveTerrarium,
} from '../src/engine/storage';
import {
  WEATHER_CACHE_KEY,
  WEATHER_CACHE_TTL_MS,
  createFallbackWeather,
  fetchWeatherWithCache,
  writeWeatherCache,
  type StorageLike,
} from '../src/engine/weather';

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

describe('Storage Serialization, Corruption Recovery & Weather Cache', () => {
  it('round-trips world state cleanly preserving generation, structures, and bots', () => {
    const storage = new MemoryStorage();
    const state = createInitialState();
    state.maxGeneration = 4;
    state.structures.push(createStructure(state, 'rain_dome', 560, 'Lum-12-G4', 2));

    const saved = saveTerrarium(state, 'heavy_rain', storage, 1_700_000_000_000);
    expect(saved).toBe(true);
    expect(storage.getItem(STORAGE_KEY)).toBeTruthy();

    const loaded = loadTerrarium(storage);
    expect(loaded.corrupted).toBe(false);
    expect(loaded.payload).not.toBeNull();
    expect(loaded.payload?.weatherOverride).toBe('heavy_rain');
    expect(loaded.payload?.state.maxGeneration).toBe(4);
    expect(loaded.payload?.state.structures).toHaveLength(1);
    expect(loaded.payload?.state.structures[0].tier).toBe(2);
    expect(loaded.payload?.state.bots.length).toBe(state.bots.length);

    clearTerrarium(storage);
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('recovers gracefully from malformed JSON and invalid schema payloads', () => {
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, '{not valid json!!!');
    const badJson = loadTerrarium(storage);
    expect(badJson.corrupted).toBe(true);
    expect(badJson.payload).toBeNull();
    expect(badJson.warning).toBeTruthy();
    expect(storage.getItem(STORAGE_KEY)).toBeNull();

    storage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 99, state: {} }));
    const badSchema = loadTerrarium(storage);
    expect(badSchema.corrupted).toBe(true);
    expect(badSchema.payload).toBeNull();
  });

  it('honors 30-minute Open-Meteo weather cache TTL and falls back cleanly offline', async () => {
    const storage = new MemoryStorage();
    const now = 1_700_000_000_000;
    const cached = createFallbackWeather(undefined, now);
    cached.temperatureC = 28.5;
    cached.pm25 = 12.3;
    writeWeatherCache(cached, storage, now);

    const fetchSpy = vi.fn<typeof fetch>(() =>
      Promise.reject(new Error('Network offline')),
    );

    const freshHit = await fetchWeatherWithCache(undefined, {
      storage,
      fetchImpl: fetchSpy,
      nowMs: now + WEATHER_CACHE_TTL_MS - 1_000,
    });
    expect(freshHit.source).toBe('cache');
    expect(freshHit.temperatureC).toBe(28.5);
    expect(fetchSpy).not.toHaveBeenCalled();

    const expiredOffline = await fetchWeatherWithCache(undefined, {
      storage,
      fetchImpl: fetchSpy,
      nowMs: now + WEATHER_CACHE_TTL_MS + 5_000,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(expiredOffline.temperatureC).toBe(28.5);

    const emptyOffline = await fetchWeatherWithCache(undefined, {
      storage: new MemoryStorage(),
      fetchImpl: fetchSpy,
      nowMs: now,
    });
    expect(emptyOffline.source).toBe('fallback');
    expect(storage.getItem(WEATHER_CACHE_KEY)).toBeTruthy();
  });
});
