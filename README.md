# BioMind Terrarium

An offline-capable, Bioluminescent Sketchbook PWA terrarium where lightweight on-device neuroevolution prototypes (`10 -> 10 tanh -> 4`) forage Knowledge Seeds, adapt morphologically to live weather (Open-Meteo), and build decaying/merging synergy structures inside a cross-section glass bio-dome.

## Quick Start

```bash
npm install
npm run dev
```

## Verification Commands

```bash
npm run typecheck
npm run build
npm test
```

## TASK-002 Features

### 1. Sanitized Knowledge Seed Pack Import (`biomind_seed_pack_v1`)
Open **Knowledge Almanac → Import & Sync** to import a sanitized JSON seed pack:
- Enforces `schemaVersion: "1.0"`, `source: "takeout_2026" | "sheets_sync" | "manual"`, valid ISO `generatedAt`, and max **50 seeds** (`weight` in `0.1..1.0`).
- Rejects files **> 500 KB** to prevent accidental uploads of raw Google Takeout / `MyActivity.json` exports.
- Rejects payloads containing forbidden raw chat keys (`titleUrl`, `safeHtmlItem`, `subtitles`, `messages`, `transcript`, `chatHistory`, `conversation`).
- Deduplicates by normalized `id` (updating weight when higher), immediately drops glowing spores from the top canopy, and persists custom seeds in `localStorage` backward-compatibly with TASK-001 saves.

### 2. Google Sheets Apps Script 2-Way Sync
- Zero secrets or URLs committed to this repository.
- Paste your Apps Script Web App URL (`https://...`) in **Knowledge Almanac → Import & Sync** (stored only in `localStorage` key `biomind_sync_config_v1`).
- Ready-to-copy script: [`docs/apps_script_template.gs`](docs/apps_script_template.gs) supporting `Knowledge_Seeds` and `Terrarium_Log` tabs.
- **CORS-safe (iOS Safari compliant):** `GET <url>?action=pullSeeds` (no custom headers) and `POST <url>` with `Content-Type: text/plain;charset=utf-8` sending sanitized ecosystem summaries only.

### 3. Colab Brain Checkpoint Bridge (`biomind_brain_checkpoint_v1`)
- Export any inspected bot (from **X-Ray Bot Inspector**) or the best-fitness bot (from **Import & Sync**) as `biomind_brain_checkpoint_v1.json`.
- Import a validated checkpoint JSON to inject a `Colab-` upgraded prototype into the dome while preserving the population ceiling (`<= 16`, archiving oldest/lowest-fitness to Lineage Archive if full).
- Rejects `NaN`, `Infinity`, or mismatched neural layer shapes (`10 -> 10 -> 4`).

## Core Invariants
- Zero per-frame `ctx.shadowBlur` in `src/`; `DPR <= 2`.
- Population floor `>= 3`, ceiling `<= 16`, lineage archive `<= 50`, structures `<= 8`.
- Offline catch-up cap `<= 24h` (`< 50ms`).
- Touch targets `>= 44x44px` across Desktop (`1280x800`), iPad (`1024x768`), and iPhone (`390x844`).
- `vite.config.ts` deploys at `/` (no base path modification).
