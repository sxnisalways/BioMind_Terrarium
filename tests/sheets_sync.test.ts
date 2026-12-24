import { describe, expect, it, vi } from 'vitest';
import { SEED_PACK_SCHEMA } from '../src/data/seedSchema';
import {
  SYNC_CONFIG_STORAGE_KEY,
  buildEcosystemLogPayload,
  buildPullSeedsUrl,
  clearSyncConfig,
  loadSyncConfig,
  pullSeedsFromSheet,
  pushLogToSheet,
  saveSyncConfig,
  validateWebAppUrl,
} from '../src/engine/sheetsSync';
import { createInitialState, createStructure } from '../src/engine/simulation';
import type { StorageLike } from '../src/engine/weather';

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

const TEST_URL = 'https://script.google.com/macros/s/EXAMPLE_DEPLOYMENT/exec';

describe('Google Sheets Apps Script 2-Way Sync (CORS-Safe)', () => {
  it('validates https-only Web App URLs and persists config only under biomind_sync_config_v1', () => {
    expect(validateWebAppUrl('http://insecure.example.com/exec').ok).toBe(false);
    expect(validateWebAppUrl('not a url').ok).toBe(false);
    const ok = validateWebAppUrl(TEST_URL);
    expect(ok.ok).toBe(true);
    expect(buildPullSeedsUrl(TEST_URL)).toBe(`${TEST_URL}?action=pullSeeds`);

    const storage = new MemoryStorage();
    saveSyncConfig(
      {
        webAppUrl: TEST_URL,
        lastPullAt: '2026-12-24T08:00:00Z',
        lastPullCount: 2,
        lastPushAt: null,
        lastStatus: 'Ready',
      },
      storage,
    );
    expect(storage.getItem(SYNC_CONFIG_STORAGE_KEY)).toBeTruthy();
    const loaded = loadSyncConfig(storage);
    expect(loaded.webAppUrl).toBe(TEST_URL);
    expect(loaded.lastPullCount).toBe(2);

    clearSyncConfig(storage);
    expect(storage.getItem(SYNC_CONFIG_STORAGE_KEY)).toBeNull();
  });

  it('performs CORS-safe GET ?action=pullSeeds with no custom headers and rejects invalid raw chat payloads', async () => {
    const validResponse = {
      schema: SEED_PACK_SCHEMA,
      schemaVersion: '1.0',
      source: 'sheets_sync',
      generatedAt: '2026-12-24T08:10:00Z',
      seeds: [
        { id: 'moss_optics', label: 'Moss Optics', category: 'environment', weight: 0.8 },
      ],
    };
    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify(validResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const res = await pullSeedsFromSheet(TEST_URL, { fetchImpl: fetchMock });
    expect(res.ok).toBe(true);
    expect(res.seeds).toHaveLength(1);
    expect(res.seeds[0].id).toBe('moss_optics');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchMock.mock.calls[0];
    expect(String(calledUrl)).toBe(`${TEST_URL}?action=pullSeeds`);
    expect(init?.method).toBe('GET');
    expect(init?.headers).toBeUndefined();

    const unsafeMock = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify({ ...validResponse, messages: ['private'] }), {
        status: 200,
      }),
    );
    const blocked = await pullSeedsFromSheet(TEST_URL, { fetchImpl: unsafeMock });
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toMatch(/privacy|messages/i);
  });

  it('sends CORS-safe POST with Content-Type: text/plain;charset=utf-8 and sanitized summary payload', async () => {
    const state = createInitialState();
    state.maxGeneration = 3;
    state.structures.push(createStructure(state, 'moss_filter_tower', 600, 'Lum-11-G3', 1));

    const payload = buildEcosystemLogPayload(state, '2026-12-24T08:15:00Z');
    expect(payload.generation).toBe(3);
    expect(payload.activeBots).toBe(state.bots.length);
    expect(payload.structuresCount).toBe(1);
    expect(payload.discoveredRecipes).toContain('Moss Air-Filter Tower');

    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    const res = await pushLogToSheet(TEST_URL, state, {
      fetchImpl: fetchMock,
      nowIso: '2026-12-24T08:15:00Z',
    });
    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe(
      'text/plain;charset=utf-8',
    );
    const bodyObj = JSON.parse(String(init?.body));
    expect(bodyObj.event).toBe('terrarium_log');
    expect(bodyObj.messages).toBeUndefined();
    expect(bodyObj.webAppUrl).toBeUndefined();
  });

  it('handles offline network failures gracefully without throwing', async () => {
    const offlineFetch = vi.fn<typeof fetch>(() => Promise.reject(new Error('Offline')));
    const pullRes = await pullSeedsFromSheet(TEST_URL, { fetchImpl: offlineFetch });
    expect(pullRes.ok).toBe(false);
    expect(pullRes.error).toMatch(/Offline/);

    const pushRes = await pushLogToSheet(TEST_URL, createInitialState(), {
      fetchImpl: offlineFetch,
    });
    expect(pushRes.ok).toBe(false);
    expect(pushRes.error).toMatch(/Offline/);
  });
});
