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
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) +
    ' · ' +
    d.toLocaleDateString('th-TH', { month: 'short', day: 'numeric' });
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
      const msg = `ไฟล์ "${file.name}" ใหญ่เกิน 500 KB`;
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
      const msg = 'อ่านไฟล์ JSON ไม่สำเร็จ';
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
      const msg = 'อ่านไฟล์สมอง (.json) ไม่สำเร็จ';
      setLocalError(msg);
      onFeedback(msg, 'warning');
    }
  };

  const hasSavedUrl = Boolean(syncConfig.webAppUrl.trim());

  return (
    <div className="space-y-3.5" data-testid="sync-panel">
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
      <section className="rounded-2xl border border-white/10 bg-black/25 p-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-[#b7e8ad]">
            นำเข้าชุดเมล็ด (.json)
          </h3>
          <span className="shrink-0 rounded-full bg-[#7ab66e]/20 px-2 py-0.5 font-mono text-[10px] text-[#c7f0bf]">
            {customSeedCount} เมล็ด
          </span>
        </div>

        <input
          ref={seedFileRef}
          type="file"
          accept=".json,application/json"
          data-testid="seed-pack-file-input"
          onChange={(e) => void handleSeedFileChange(e)}
          className="sr-only"
          aria-label="เลือกไฟล์ชุดเมล็ด JSON"
        />

        <div className="mt-2.5">
          <button
            type="button"
            data-testid="import-seed-pack-btn"
            onClick={() => seedFileRef.current?.click()}
            className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[#7ab66e]/50 bg-[#7ab66e]/20 px-3 text-xs font-semibold text-[#d2f5cb] hover:bg-[#7ab66e]/30"
          >
            เลือกไฟล์เมล็ด
          </button>
        </div>
      </section>

      {/* 2. Google Sheets Apps Script 2-Way Sync */}
      <section className="rounded-2xl border border-white/10 bg-black/25 p-3">
        <h3 className="text-xs font-semibold text-[#9ef2f5]">
          ซิงค์ Google Sheets
        </h3>

        <label className="mt-2 block text-[10px] text-[#f3ead8]/65" htmlFor="sheets-url-input">
          Apps Script URL (https://)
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
            บันทึก
          </button>
          <button
            type="button"
            data-testid="clear-sync-url-btn"
            onClick={handleClearUrl}
            className="flex min-h-[44px] items-center justify-center rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-[#f3ead8]/80 hover:bg-white/10"
          >
            ล้าง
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
            {syncBusy ? 'กำลังซิงค์…' : 'ดึงเมล็ด'}
          </button>
          <button
            type="button"
            data-testid="push-sheets-btn"
            disabled={!hasSavedUrl || syncBusy}
            onClick={onPushSheets}
            className="flex min-h-[44px] items-center justify-center rounded-xl border border-[#f6c768]/45 bg-[#f6c768]/15 px-3 text-xs font-semibold text-[#ffe8b3] hover:bg-[#f6c768]/25 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {syncBusy ? 'กำลังซิงค์…' : 'ส่งบันทึก'}
          </button>
        </div>

        <div className="mt-2 space-y-0.5 rounded-xl bg-black/25 px-3 py-2 text-[10px] text-[#f3ead8]/65">
          <div className="flex justify-between gap-2">
            <span>ดึงล่าสุด</span>
            <span className="font-mono text-[#f3ead8]/85">
              {formatSyncTimestamp(syncConfig.lastPullAt)}
              {syncConfig.lastPullAt ? ` (${syncConfig.lastPullCount})` : ''}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span>ส่งล่าสุด</span>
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
        className="rounded-2xl border border-white/10 bg-black/25 p-3"
      >
        <h3 className="text-xs font-semibold text-[#f6d178]">
          สมอง Colab (10→10→4)
        </h3>

        {bestBotSummary && (
          <div className="mt-2 rounded-xl bg-black/30 px-3 py-1.5 text-[10px] text-[#f3ead8]/75">
            ตัวเก่งสุด: <span className="font-semibold text-[#f6d178]">{bestBotSummary.lineageId}</span>
            {' · '}รุ่น {bestBotSummary.generation}
            {' · '}ฟิต {bestBotSummary.fitness.toFixed(0)}
          </div>
        )}

        <input
          ref={brainFileRef}
          type="file"
          accept=".json,application/json"
          data-testid="brain-checkpoint-file-input"
          onChange={(e) => void handleBrainFileChange(e)}
          className="sr-only"
          aria-label="เลือกไฟล์สมอง Colab JSON"
        />

        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="export-best-brain-btn"
            disabled={!bestBotSummary}
            onClick={onExportBestBrain}
            className="flex min-h-[44px] items-center justify-center rounded-xl border border-[#f6c768]/50 bg-[#f6c768]/18 px-3 text-xs font-semibold text-[#ffe8b3] hover:bg-[#f6c768]/28 disabled:opacity-45"
          >
            ส่งออกสมอง
          </button>
          <button
            type="button"
            data-testid="import-brain-btn"
            onClick={() => brainFileRef.current?.click()}
            className="flex min-h-[44px] items-center justify-center rounded-xl border border-[#b6a0e6]/55 bg-[#b6a0e6]/18 px-3 text-xs font-semibold text-[#e6dbff] hover:bg-[#b6a0e6]/28"
          >
            นำเข้าสมอง
          </button>
        </div>
      </section>
    </div>
  );
}
