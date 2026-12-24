import { useRef, useState, type ChangeEvent } from 'react';
import { MAX_SEED_PACK_BYTES, parseSeedPackJson } from '../data/seedSchema';
import { parseBrainCheckpointJson, type BrainCheckpointV1 } from '../engine/neural';
import {
  type SheetsSyncConfig,
  validateWebAppUrl,
} from '../engine/sheetsSync';
import type { CustomKnowledgeSeed } from '../engine/types';

interface SyncPanelProps {
  customSeedCount: number;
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
}

function formatSyncTimestamp(iso: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) +
    ' · ' +
    d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function SyncPanel({
  customSeedCount,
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
}: SyncPanelProps) {
  const seedFileRef = useRef<HTMLInputElement | null>(null);
  const brainFileRef = useRef<HTMLInputElement | null>(null);
  const [urlInput, setUrlInput] = useState(syncConfig.webAppUrl);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSeedFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > MAX_SEED_PACK_BYTES) {
      const msg = `Rejected "${file.name}" (${Math.round(file.size / 1024)} KB). Max allowed size is 500 KB to block raw Takeout dumps.`;
      setLocalError(msg);
      onFeedback(msg, 'warning');
      return;
    }

    try {
      const text = await file.text();
      const parsed = parseSeedPackJson(text, file.size);
      if (!parsed.ok) {
        setLocalError(parsed.error);
        onFeedback(parsed.error, 'warning');
        return;
      }
      setLocalError(null);
      onImportSeeds(parsed.normalizedSeeds, file.name);
    } catch {
      const msg = 'Unable to read the selected JSON file.';
      setLocalError(msg);
      onFeedback(msg, 'warning');
    }
  };

  const handleSaveUrl = () => {
    const validated = validateWebAppUrl(urlInput);
    if (!validated.ok) {
      setLocalError(validated.error);
      onFeedback(validated.error, 'warning');
      return;
    }
    setLocalError(null);
    setUrlInput(validated.url);
    onSaveSyncUrl(validated.url);
  };

  const handleClearUrl = () => {
    setUrlInput('');
    setLocalError(null);
    onClearSyncUrl();
  };

  const handleBrainFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseBrainCheckpointJson(text, file.size);
      if (!parsed.ok) {
        setLocalError(parsed.error);
        onFeedback(parsed.error, 'warning');
        return;
      }
      setLocalError(null);
      onImportBrainCheckpoint(parsed.checkpoint);
    } catch {
      const msg = 'Unable to read the selected brain checkpoint file.';
      setLocalError(msg);
      onFeedback(msg, 'warning');
    }
  };

  const hasSavedUrl = Boolean(syncConfig.webAppUrl.trim());

  return (
    <div className="space-y-4" data-testid="sync-panel">
      {localError && (
        <div
          role="alert"
          data-testid="sync-panel-error"
          className="rounded-2xl border border-[#df8c8c]/55 bg-[#df8c8c]/15 px-3 py-2 text-[11px] leading-snug text-[#ffd4d4]"
        >
          {localError}
        </div>
      )}

      {/* 1. Sanitized Knowledge Seed JSON Import */}
      <section className="rounded-2xl border border-white/10 bg-black/25 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#b7e8ad]">
              Seed Pack Import (JSON)
            </h3>
            <p className="mt-1 text-[10px] leading-relaxed text-[#f3ead8]/70">
              Import sanitized <span className="font-mono">biomind_seed_pack_v1</span> topics
              (max 500 KB, max 50 seeds). Raw chat logs &amp; Takeout dumps are automatically rejected.
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-[#7ab66e]/20 px-2 py-0.5 font-mono text-[10px] text-[#c7f0bf]">
            {customSeedCount} custom
          </span>
        </div>

        <input
          ref={seedFileRef}
          type="file"
          accept=".json,application/json"
          data-testid="seed-pack-file-input"
          onChange={(e) => void handleSeedFileChange(e)}
          className="sr-only"
          aria-label="Choose sanitized knowledge seed pack JSON file"
        />

        <div className="mt-3">
          <button
            type="button"
            data-testid="import-seed-pack-btn"
            onClick={() => seedFileRef.current?.click()}
            className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[#7ab66e]/50 bg-[#7ab66e]/20 px-3 text-xs font-semibold text-[#d2f5cb] hover:bg-[#7ab66e]/30"
          >
            Import Seed Pack (.json)
          </button>
        </div>
      </section>

      {/* 2. Google Sheets Apps Script 2-Way Sync */}
      <section className="rounded-2xl border border-white/10 bg-black/25 p-3.5">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#9ef2f5]">
          Google Sheets 2-Way Sync
        </h3>
        <p className="mt-1 text-[10px] leading-relaxed text-[#f3ead8]/70">
          Stored only in local browser storage (<span className="font-mono">biomind_sync_config_v1</span>).
          Zero secrets in repo. Uses CORS-safe GET/POST for iOS Safari.
        </p>

        <label className="mt-2.5 block text-[10px] text-[#f3ead8]/65" htmlFor="sheets-url-input">
          Apps Script Web App URL (https://)
        </label>
        <input
          id="sheets-url-input"
          data-testid="sheets-url-input"
          type="url"
          inputMode="url"
          autoComplete="off"
          placeholder="https://script.google.com/macros/s/.../exec"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          className="mt-1 min-h-[44px] w-full rounded-xl border border-white/15 bg-black/40 px-3 text-xs text-[#f3ead8] placeholder:text-[#f3ead8]/35 focus:border-[#6be5e8]/60 focus:outline-none"
        />

        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="save-sync-url-btn"
            onClick={handleSaveUrl}
            className="flex min-h-[44px] items-center justify-center rounded-xl border border-[#6be5e8]/45 bg-[#6be5e8]/15 px-3 text-xs font-semibold text-[#c9f9fb] hover:bg-[#6be5e8]/25"
          >
            Save URL
          </button>
          <button
            type="button"
            data-testid="clear-sync-url-btn"
            onClick={handleClearUrl}
            className="flex min-h-[44px] items-center justify-center rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-[#f3ead8]/80 hover:bg-white/10"
          >
            Clear URL
          </button>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="pull-sheets-btn"
            disabled={!hasSavedUrl || syncBusy}
            onClick={onPullSheets}
            className="flex min-h-[44px] items-center justify-center rounded-xl border border-[#7ab66e]/45 bg-[#7ab66e]/15 px-3 text-xs font-semibold text-[#c7f0bf] hover:bg-[#7ab66e]/25 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {syncBusy ? 'Syncing…' : 'Pull Seeds'}
          </button>
          <button
            type="button"
            data-testid="push-sheets-btn"
            disabled={!hasSavedUrl || syncBusy}
            onClick={onPushSheets}
            className="flex min-h-[44px] items-center justify-center rounded-xl border border-[#f6c768]/45 bg-[#f6c768]/15 px-3 text-xs font-semibold text-[#ffe8b3] hover:bg-[#f6c768]/25 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {syncBusy ? 'Syncing…' : 'Push Log'}
          </button>
        </div>

        <div className="mt-2.5 space-y-0.5 rounded-xl bg-black/25 px-3 py-2 text-[10px] text-[#f3ead8]/65">
          <div className="flex justify-between gap-2">
            <span>Last Pull:</span>
            <span className="font-mono text-[#f3ead8]/85">
              {formatSyncTimestamp(syncConfig.lastPullAt)}
              {syncConfig.lastPullAt ? ` (${syncConfig.lastPullCount})` : ''}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Last Push:</span>
            <span className="font-mono text-[#f3ead8]/85">
              {formatSyncTimestamp(syncConfig.lastPushAt)}
            </span>
          </div>
          {syncConfig.lastStatus && (
            <div className="truncate pt-0.5 text-[10px] text-[#9ef2f5]/90">
              {syncConfig.lastStatus}
            </div>
          )}
        </div>
      </section>

      {/* 3. Colab Brain Checkpoint Bridge */}
      <section
        data-testid="brain-checkpoint-section"
        className="rounded-2xl border border-white/10 bg-black/25 p-3.5"
      >
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#f6d178]">
          Colab Brain Checkpoint (.json)
        </h3>
        <p className="mt-1 text-[10px] leading-relaxed text-[#f3ead8]/70">
          Export best-fitness <span className="font-mono">10→10→4</span> weights for Google Colab GPU upgrades, or import a validated checkpoint back into the dome.
        </p>

        {bestBotSummary && (
          <div className="mt-2 rounded-xl bg-black/30 px-3 py-1.5 text-[10px] text-[#f3ead8]/75">
            Best Bot: <span className="font-semibold text-[#f6d178]">{bestBotSummary.lineageId}</span>
            {' · '}Gen {bestBotSummary.generation}
            {' · '}Fit {bestBotSummary.fitness.toFixed(1)}
          </div>
        )}

        <input
          ref={brainFileRef}
          type="file"
          accept=".json,application/json"
          data-testid="brain-checkpoint-file-input"
          onChange={(e) => void handleBrainFileChange(e)}
          className="sr-only"
          aria-label="Choose Colab brain checkpoint JSON file"
        />

        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            data-testid="export-best-brain-btn"
            disabled={!bestBotSummary}
            onClick={onExportBestBrain}
            className="flex min-h-[44px] items-center justify-center rounded-xl border border-[#f6c768]/50 bg-[#f6c768]/18 px-3 text-xs font-semibold text-[#ffe8b3] hover:bg-[#f6c768]/28 disabled:opacity-45"
          >
            Export Best Brain
          </button>
          <button
            type="button"
            data-testid="import-brain-btn"
            onClick={() => brainFileRef.current?.click()}
            className="flex min-h-[44px] items-center justify-center rounded-xl border border-[#b6a0e6]/55 bg-[#b6a0e6]/18 px-3 text-xs font-semibold text-[#e6dbff] hover:bg-[#b6a0e6]/28"
          >
            Import Checkpoint
          </button>
        </div>
      </section>
    </div>
  );
}
