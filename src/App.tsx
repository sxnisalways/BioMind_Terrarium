import { useCallback, useEffect, useRef, useState } from 'react';
import { AwayDigestCard } from './components/AwayDigestCard';
import { BotInspector } from './components/BotInspector';
import { HudBar } from './components/HudBar';
import { KnowledgeDrawer } from './components/KnowledgeDrawer';
import { LineageDrawer } from './components/LineageDrawer';
import { ResetModal } from './components/ResetModal';
import { TimelineDrawer } from './components/TimelineDrawer';
import { Toast } from './components/Toast';
import { WeatherOverridePill } from './components/WeatherOverridePill';
import { AmbientSoundEngine } from './engine/audio';
import {
  applyPan,
  applyZoomAt,
  computePresetCamera,
  createInitialCamera,
  screenToWorld,
  stepCameraSmoothing,
  worldToScreen,
} from './engine/camera';
import {
  AWAY_DIGEST_MIN_MS,
  appendEventLog,
  buildAwayDigest,
  ensureBaselineSnapshot,
} from './engine/eventLog';
import { deriveMorphology } from './engine/morphology';
import {
  exportBrainCheckpoint,
  serializeBrainCheckpoint,
  type BrainCheckpointV1,
} from './engine/neural';
import { TerrariumRenderer, getClampedDpr } from './engine/renderer';
import { exportFieldNotePng } from './engine/shareCard';
import {
  clearSyncConfig,
  downloadJsonFile,
  loadSyncConfig,
  pullSeedsFromSheet,
  pushLogToSheet,
  saveSyncConfig,
  type SheetsSyncConfig,
} from './engine/sheetsSync';
import {
  applyOfflineCatchup,
  createInitialState,
  getBestBot,
  injectBrainCheckpointBot,
  mergeAndDropCustomSeeds,
  stepSimulation,
} from './engine/simulation';
import { clearTerrarium, loadTerrarium, saveTerrarium } from './engine/storage';
import type {
  AwayDigestSummary,
  Bot,
  CameraState,
  CustomKnowledgeSeed,
  SimSpeed,
  TerrariumState,
  WeatherData,
  WeatherOverrideMode,
} from './engine/types';
import {
  createFallbackWeather,
  fetchWeatherWithCache,
  requestBrowserGeolocation,
  resolveEffectiveWeather,
  type WeatherCoords,
} from './engine/weather';

const AUTO_SAVE_INTERVAL_MS = 15_000;
const HUD_SYNC_INTERVAL_MS = 180;
const WEATHER_POLL_INTERVAL_MS = 15 * 60 * 1000;

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<TerrariumRenderer | null>(null);
  const audioRef = useRef<AmbientSoundEngine | null>(null);
  const coordsRef = useRef<WeatherCoords | undefined>(undefined);
  const corruptedRecoveredRef = useRef(false);

  const initialBootRef = useRef<{
    state: TerrariumState;
    weatherOverride: WeatherOverrideMode;
    toast: { message: string; tone: 'info' | 'warning' } | null;
    awayDigest: AwayDigestSummary | null;
  } | null>(null);

  if (!initialBootRef.current) {
    const loaded = loadTerrarium();
    let state: TerrariumState;
    let weatherOverride: WeatherOverrideMode = 'auto';
    let toast: { message: string; tone: 'info' | 'warning' } | null = null;
    let awayDigest: AwayDigestSummary | null = null;

    if (loaded.payload) {
      state = loaded.payload.state;
      weatherOverride = loaded.payload.weatherOverride;
      const elapsedMs = Date.now() - loaded.payload.savedAt;
      if (elapsedMs > 5_000) {
        const catchupWeather = resolveEffectiveWeather(
          createFallbackWeather(),
          weatherOverride,
        );
        const result = applyOfflineCatchup(state, elapsedMs, catchupWeather);
        awayDigest = result.awayDigest ?? null;
        if (!awayDigest) {
          const mins = Math.max(1, Math.round(result.simulatedSec / 60));
          toast = {
            message: `ยินดีต้อนรับกลับ — อัปเดตเวลาที่หายไป ${mins >= 60 ? `${(mins / 60).toFixed(1)} ชม.` : `${mins} นาที`}`,
            tone: 'info',
          };
        }
      }
    } else {
      state = createInitialState();
      if (loaded.corrupted && loaded.warning) {
        corruptedRecoveredRef.current = true;
        toast = { message: loaded.warning, tone: 'warning' };
      }
    }
    initialBootRef.current = { state, weatherOverride, toast, awayDigest };
  }

  const stateRef = useRef<TerrariumState>(initialBootRef.current.state);
  const weatherBaseRef = useRef<WeatherData>(createFallbackWeather());
  const weatherOverrideRef = useRef<WeatherOverrideMode>(
    initialBootRef.current.weatherOverride,
  );
  const effectiveWeatherRef = useRef<WeatherData>(
    resolveEffectiveWeather(weatherBaseRef.current, weatherOverrideRef.current),
  );
  const speedRef = useRef<SimSpeed>(1);
  const selectedBotIdRef = useRef<string | null>(null);
  const cameraRef = useRef<CameraState>(
    createInitialCamera(
      typeof window !== 'undefined' ? window.innerWidth : 1280,
      typeof window !== 'undefined' ? window.innerHeight : 800,
    ),
  );
  const dprRef = useRef<number>(getClampedDpr());

  const [speed, setSpeed] = useState<SimSpeed>(1);
  const [overrideMode, setOverrideMode] = useState<WeatherOverrideMode>(
    initialBootRef.current.weatherOverride,
  );
  const [effectiveWeather, setEffectiveWeather] = useState<WeatherData>(
    effectiveWeatherRef.current,
  );
  const [activePanel, setActivePanel] = useState<'weather' | 'knowledge' | 'lineage' | 'timeline' | null>(null);
  const [selectedBotId, setSelectedBotId] = useState<string | null>(null);
  const [showResetModal, setShowResetModal] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [locating, setLocating] = useState(false);
  const [syncConfig, setSyncConfig] = useState<SheetsSyncConfig>(() => loadSyncConfig());
  const [syncBusy, setSyncBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [awayDigest, setAwayDigest] = useState<AwayDigestSummary | null>(
    initialBootRef.current.awayDigest,
  );
  const [toast, setToast] = useState<{ message: string; tone: 'info' | 'warning' } | null>(
    initialBootRef.current.toast,
  );
  const [, setHudPulse] = useState(0);
  const milestoneBurstTriggeredRef = useRef(false);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    selectedBotIdRef.current = selectedBotId;
  }, [selectedBotId]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 6500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const applyWeatherUpdate = useCallback(
    (base: WeatherData, mode: WeatherOverrideMode) => {
      weatherBaseRef.current = base;
      weatherOverrideRef.current = mode;
      const resolved = resolveEffectiveWeather(base, mode);
      effectiveWeatherRef.current = resolved;
      setEffectiveWeather(resolved);
      audioRef.current?.updateFromWeather(resolved);
    },
    [],
  );

  const refreshWeather = useCallback(
    async (forceRefresh = false) => {
      const data = await fetchWeatherWithCache(coordsRef.current, { forceRefresh });
      applyWeatherUpdate(data, weatherOverrideRef.current);
    },
    [applyWeatherUpdate],
  );

  // Weather bootstrap + periodic refresh
  useEffect(() => {
    void refreshWeather(false);
    const id = window.setInterval(() => {
      void refreshWeather(false);
    }, WEATHER_POLL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [refreshWeather]);

  // Persistence: initial save, 15s auto-save, visibilitychange, pagehide, beforeunload
  useEffect(() => {
    const flush = () => {
      saveTerrarium(stateRef.current, weatherOverrideRef.current);
    };
    flush();

    const intervalId = window.setInterval(flush, AUTO_SAVE_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
    };
  }, []);

  // Main Canvas 2D Loop & Gestural Camera
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    rendererRef.current = new TerrariumRenderer();
    audioRef.current = new AmbientSoundEngine();
    audioRef.current.updateFromWeather(effectiveWeatherRef.current);

    let vw = window.innerWidth;
    let vh = window.innerHeight;

    const resizeCanvas = () => {
      vw = Math.max(240, window.innerWidth);
      vh = Math.max(240, window.innerHeight);
      const dpr = getClampedDpr();
      dprRef.current = dpr;
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      canvas.style.width = `${vw}px`;
      canvas.style.height = `${vh}px`;
      cameraRef.current = computePresetCamera(vw, vh);
    };

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    // Expose read-only diagnostic bridge for automated verification
    window.__BIOMIND_DEBUG__ = {
      getTickCount: () => stateRef.current.tickCount,
      getDpr: () => dprRef.current,
      getCanvasInfo: () => ({
        cssWidth: vw,
        cssHeight: vh,
        pixelWidth: canvas.width,
        pixelHeight: canvas.height,
        dpr: dprRef.current,
      }),
      getBotScreenCoords: () =>
        stateRef.current.bots.map((b) => {
          const pt = worldToScreen(cameraRef.current, b.x, b.y, vw, vh);
          return {
            id: b.id,
            lineageId: b.lineageId,
            x: pt.x,
            y: pt.y,
            radius: deriveMorphology(b).scale * cameraRef.current.zoom,
          };
        }),
      getStateSummary: () => ({
        activeBots: stateRef.current.bots.length,
        maxGeneration: stateRef.current.maxGeneration,
        structures: stateRef.current.structures.length,
        lineageArchiveCount: stateRef.current.lineageArchive.length,
        waterLevel: stateRef.current.waterLevel,
        simTimeSec: stateRef.current.simTimeSec,
        weatherOverride: weatherOverrideRef.current,
        speed: speedRef.current,
        tickCount: stateRef.current.tickCount,
        corruptedRecovered: corruptedRecoveredRef.current,
        customSeedsCount: stateRef.current.customSeeds?.length ?? 0,
        sporesCount: stateRef.current.spores.length,
      }),
      getCameraState: () => ({
        x: cameraRef.current.x,
        y: cameraRef.current.y,
        zoom: cameraRef.current.zoom,
      }),
      forceSave: () => saveTerrarium(stateRef.current, weatherOverrideRef.current),
      getEventLogSummary: () => {
        const log = stateRef.current.eventLog ?? [];
        return {
          count: log.length,
          hasBaseline: Boolean(stateRef.current.baselineSnapshot),
          lastEventTh: log.length > 0 ? log[log.length - 1].textTh : null,
          milestoneCount: log.filter((e) => Boolean(e.isMilestone)).length,
        };
      },
      simulateAwayReturn: (elapsedMs = 2 * 60 * 60 * 1000) => {
        const safeElapsed = Math.max(AWAY_DIGEST_MIN_MS, elapsedMs);
        const result = applyOfflineCatchup(stateRef.current, safeElapsed, effectiveWeatherRef.current);
        let digest = result.awayDigest ?? null;
        if (!digest) {
          const sample = appendEventLog(stateRef.current, {
            category: 'evolution',
            isOffline: true,
            isMilestone: true,
            textTh: `ทดสอบสรุปช่วงไม่อยู่: บอทยังเติบโตต่อเนื่อง (รุ่น ${stateRef.current.maxGeneration})`,
          });
          digest = buildAwayDigest({
            elapsedMs: safeElapsed,
            generationDelta: 1,
            structuresBuiltDelta: 0,
            structuresUpgradedDelta: 0,
            newSeedsCount: 0,
            birthsDelta: result.birthsDelta,
            archiveDelta: result.archiveDelta,
            events: [sample],
          });
        }
        if (digest) {
          milestoneBurstTriggeredRef.current = false;
          setAwayDigest(digest);
          if (digest.hasMilestone) {
            rendererRef.current?.triggerMilestoneBurst(32);
            audioRef.current?.playWelcomeChime();
          }
        }
        setHudPulse((p) => p + 1);
        return {
          triggered: Boolean(digest),
          hasMilestone: Boolean(digest?.hasMilestone),
          durationTh: digest?.durationTh ?? null,
          highlightsCount: digest?.highlights.length ?? 0,
        };
      },
      generateShareCard: async () => {
        const res = await exportFieldNotePng({
          state: stateRef.current,
          weather: effectiveWeatherRef.current,
          sourceCanvas: canvasRef.current,
          download: false,
        });
        return {
          width: res.width,
          height: res.height,
          hasBlob: Boolean(res.blob && res.blob.size > 0),
          dataUrlLength: res.dataUrl.length,
          filename: res.filename,
        };
      },
    };

    // Unified Pointer & Two-Finger Pinch Gesture Controller
    const activePointers = new Map<number, { x: number; y: number }>();
    let pointerDownPos: { x: number; y: number; id: number } | null = null;
    let movedDist = 0;
    let lastPinchDist = 0;
    let lastPinchMid: { x: number; y: number } | null = null;

    const getPinchMetrics = () => {
      const pts = Array.from(activePointers.values());
      if (pts.length < 2) return null;
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      return {
        dist: Math.hypot(dx, dy) || 1,
        mid: { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 },
      };
    };

    const onPointerDown = (e: PointerEvent) => {
      canvas.setPointerCapture?.(e.pointerId);
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) {
        pointerDownPos = { x: e.clientX, y: e.clientY, id: e.pointerId };
        movedDist = 0;
      } else if (activePointers.size === 2) {
        const pm = getPinchMetrics();
        if (pm) {
          lastPinchDist = pm.dist;
          lastPinchMid = pm.mid;
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const prev = activePointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size >= 2) {
        const pm = getPinchMetrics();
        if (pm && lastPinchDist > 0 && lastPinchMid) {
          const zoomFactor = pm.dist / lastPinchDist;
          cameraRef.current = applyZoomAt(
            cameraRef.current,
            zoomFactor,
            pm.mid.x,
            pm.mid.y,
            vw,
            vh,
          );
          cameraRef.current = applyPan(
            cameraRef.current,
            pm.mid.x - lastPinchMid.x,
            pm.mid.y - lastPinchMid.y,
          );
          lastPinchDist = pm.dist;
          lastPinchMid = pm.mid;
        }
        movedDist = 999;
      } else {
        movedDist += Math.hypot(dx, dy);
        if (movedDist > 4) {
          cameraRef.current = applyPan(cameraRef.current, dx, dy);
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) {
        lastPinchDist = 0;
        lastPinchMid = null;
      }
      if (pointerDownPos && pointerDownPos.id === e.pointerId && movedDist <= 10) {
        // Tap hit-test against active bots
        const worldPt = screenToWorld(cameraRef.current, e.clientX, e.clientY, vw, vh);
        let pickedId: string | null = null;
        let bestDist = 38 / Math.max(0.65, cameraRef.current.zoom);
        for (const bot of stateRef.current.bots) {
          const d = Math.hypot(bot.x - worldPt.x, bot.y - worldPt.y);
          const hitRadius = Math.max(bestDist, deriveMorphology(bot).scale * 1.45);
          if (d <= hitRadius && (pickedId === null || d < bestDist)) {
            pickedId = bot.id;
            bestDist = d;
          }
        }
        if (pickedId) {
          setSelectedBotId(pickedId);
          setActivePanel(null);
        } else {
          setSelectedBotId(null);
        }
      }
      if (activePointers.size === 0) {
        pointerDownPos = null;
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0014);
      cameraRef.current = applyZoomAt(cameraRef.current, factor, e.clientX, e.clientY, vw, vh);
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    let rafId = 0;
    let lastTs = performance.now();
    let hudTimerMs = 0;

    const frame = (ts: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      const currentSpeed = speedRef.current;
      if (currentSpeed > 0) {
        const totalSimDt = rawDt * currentSpeed;
        const subSteps = currentSpeed <= 1 ? 1 : currentSpeed <= 4 ? 2 : 4;
        const subDt = totalSimDt / subSteps;
        for (let s = 0; s < subSteps; s++) {
          stepSimulation(stateRef.current, subDt, effectiveWeatherRef.current);
        }
      }

      cameraRef.current = stepCameraSmoothing(cameraRef.current, rawDt);

      const dpr = dprRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      rendererRef.current?.render(
        ctx,
        vw,
        vh,
        cameraRef.current,
        stateRef.current,
        effectiveWeatherRef.current,
        selectedBotIdRef.current,
        currentSpeed > 0 ? rawDt : rawDt * 0.25,
      );

      hudTimerMs += rawDt * 1000;
      if (hudTimerMs >= HUD_SYNC_INTERVAL_MS) {
        hudTimerMs = 0;
        setHudPulse((p) => (p + 1) % 10000);
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resizeCanvas);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      audioRef.current?.dispose();
      audioRef.current = null;
      delete window.__BIOMIND_DEBUG__;
    };
  }, []);

  const handleSelectWeatherMode = (mode: WeatherOverrideMode) => {
    setOverrideMode(mode);
    applyWeatherUpdate(weatherBaseRef.current, mode);
    saveTerrarium(stateRef.current, mode);
  };

  const handleUseMyLocation = async () => {
    setLocating(true);
    try {
      const coords = await requestBrowserGeolocation();
      coordsRef.current = coords;
      const live = await fetchWeatherWithCache(coords, { forceRefresh: true });
      setOverrideMode('auto');
      applyWeatherUpdate(live, 'auto');
      setToast({ message: `Weather synced to ${coords.locationLabel}`, tone: 'info' });
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : 'Unable to access geolocation.',
        tone: 'warning',
      });
    } finally {
      setLocating(false);
    }
  };

  const handleToggleAudio = () => {
    const engine = audioRef.current;
    if (!engine) return;
    const enabled = engine.toggle();
    setAudioEnabled(enabled);
  };

  const handleRecenter = () => {
    cameraRef.current = computePresetCamera(window.innerWidth, window.innerHeight);
  };

  const handleConfirmReset = () => {
    clearTerrarium();
    const fresh = createInitialState();
    stateRef.current = fresh;
    corruptedRecoveredRef.current = false;
    setSelectedBotId(null);
    setActivePanel(null);
    setShowResetModal(false);
    setOverrideMode('auto');
    applyWeatherUpdate(weatherBaseRef.current, 'auto');
    saveTerrarium(fresh, 'auto');
    setToast({ message: 'World reset to Generation-0 prototypes.', tone: 'info' });
    setHudPulse((p) => p + 1);
  };

  const handleTogglePanel = (panel: 'weather' | 'knowledge' | 'lineage' | 'timeline') => {
    setActivePanel((cur) => (cur === panel ? null : panel));
    if (panel !== 'lineage') {
      setSelectedBotId(null);
    }
  };

  const handleExportShareCard = async () => {
    setExportBusy(true);
    try {
      const res = await exportFieldNotePng({
        state: stateRef.current,
        weather: effectiveWeatherRef.current,
        sourceCanvas: canvasRef.current,
        download: true,
      });
      setToast({
        message: `บันทึกการ์ด 9:16 เรียบร้อย (${res.width}x${res.height} PNG)`,
        tone: 'info',
      });
    } catch {
      setToast({
        message: 'ไม่สามารถสร้างการ์ด PNG ได้ในขณะนี้',
        tone: 'warning',
      });
    } finally {
      setExportBusy(false);
    }
  };

  const handleImportSeeds = (seeds: CustomKnowledgeSeed[], sourceLabel: string) => {
    const outcome = mergeAndDropCustomSeeds(stateRef.current, seeds);
    saveTerrarium(stateRef.current, weatherOverrideRef.current);
    setHudPulse((p) => p + 1);
    setToast({
      message: `Imported ${sourceLabel}: +${outcome.added.length} new, ${outcome.updated.length} upgraded (${outcome.unchangedCount} unchanged). Dropped ${outcome.spawnedCount} glowing spore(s).`,
      tone: 'info',
    });
  };

  const handleSaveSyncUrl = (url: string) => {
    const next: SheetsSyncConfig = {
      ...syncConfig,
      webAppUrl: url,
      lastStatus: 'Endpoint saved locally.',
    };
    setSyncConfig(next);
    saveSyncConfig(next);
    setToast({ message: 'Google Sheets Web App URL saved locally.', tone: 'info' });
  };

  const handleClearSyncUrl = () => {
    clearSyncConfig();
    const empty: SheetsSyncConfig = {
      webAppUrl: '',
      lastPullAt: null,
      lastPullCount: 0,
      lastPushAt: null,
      lastStatus: null,
    };
    setSyncConfig(empty);
    setToast({ message: 'Cleared Google Sheets sync configuration.', tone: 'info' });
  };

  const handlePullSheets = async () => {
    if (!syncConfig.webAppUrl) return;
    setSyncBusy(true);
    try {
      const result = await pullSeedsFromSheet(syncConfig.webAppUrl);
      const nowIso = new Date().toISOString();
      if (!result.ok) {
        const next = { ...syncConfig, lastStatus: `Pull error: ${result.error ?? 'Failed'}` };
        setSyncConfig(next);
        saveSyncConfig(next);
        setToast({ message: result.error ?? 'Failed to pull seeds from Sheets.', tone: 'warning' });
        return;
      }
      const outcome = mergeAndDropCustomSeeds(stateRef.current, result.seeds);
      saveTerrarium(stateRef.current, weatherOverrideRef.current);
      const next: SheetsSyncConfig = {
        ...syncConfig,
        lastPullAt: nowIso,
        lastPullCount: result.seeds.length,
        lastStatus: `Pulled ${result.seeds.length} seed(s) (+${outcome.added.length} new, ${outcome.updated.length} upgraded).`,
      };
      setSyncConfig(next);
      saveSyncConfig(next);
      setHudPulse((p) => p + 1);
      setToast({
        message: `Sheets pull ok: ${outcome.spawnedCount} spore(s) dropped into dome.`,
        tone: 'info',
      });
    } finally {
      setSyncBusy(false);
    }
  };

  const handlePushSheets = async () => {
    if (!syncConfig.webAppUrl) return;
    setSyncBusy(true);
    try {
      const nowIso = new Date().toISOString();
      const result = await pushLogToSheet(syncConfig.webAppUrl, stateRef.current, { nowIso });
      if (!result.ok) {
        const next = { ...syncConfig, lastStatus: `Push error: ${result.error ?? 'Failed'}` };
        setSyncConfig(next);
        saveSyncConfig(next);
        setToast({ message: result.error ?? 'Failed to push log to Sheets.', tone: 'warning' });
        return;
      }
      const next: SheetsSyncConfig = {
        ...syncConfig,
        lastPushAt: nowIso,
        lastStatus: `Pushed Gen ${result.payload.generation} (${result.payload.activeBots} bots, ${result.payload.structuresCount} structures).`,
      };
      setSyncConfig(next);
      saveSyncConfig(next);
      setToast({ message: 'Sanitized ecosystem summary pushed to Google Sheets.', tone: 'info' });
    } finally {
      setSyncBusy(false);
    }
  };

  const handleExportBotCheckpoint = (bot: Bot, source: 'terrarium_best' | 'terrarium_bot') => {
    const checkpoint = exportBrainCheckpoint({
      genome: bot.genome,
      generation: bot.generation,
      fitness: bot.fitness,
      source,
    });
    const json = serializeBrainCheckpoint(checkpoint);
    downloadJsonFile('biomind_brain_checkpoint_v1.json', json);
    setToast({
      message: `Exported ${bot.lineageId} brain checkpoint (10→10→4) for Colab.`,
      tone: 'info',
    });
  };

  const handleExportBestBrain = () => {
    const best = getBestBot(stateRef.current);
    if (!best) {
      setToast({ message: 'No active bot available to export.', tone: 'warning' });
      return;
    }
    handleExportBotCheckpoint(best, 'terrarium_best');
  };

  const handleImportBrainCheckpoint = (checkpoint: BrainCheckpointV1) => {
    const outcome = injectBrainCheckpointBot(stateRef.current, checkpoint);
    saveTerrarium(stateRef.current, weatherOverrideRef.current);
    setSelectedBotId(outcome.bot.id);
    setActivePanel(null);
    setHudPulse((p) => p + 1);
    const archivedNote = outcome.archivedBotId
      ? ` (oldest/lowest-fitness archived to respect ${stateRef.current.bots.length}-bot cap)`
      : '';
    setToast({
      message: `Injected Colab Upgraded bot ${outcome.bot.lineageId}${archivedNote}.`,
      tone: 'info',
    });
  };

  const state = stateRef.current;
  const bestBot = getBestBot(state);
  const selectedBot = selectedBotId
    ? state.bots.find((b) => b.id === selectedBotId) ?? null
    : null;

  return (
    <main className="relative h-full w-full overflow-hidden bg-[#1e2738]">
      <canvas
        ref={canvasRef}
        data-testid="terrarium-canvas"
        aria-label="BioMind Terrarium interactive canvas"
        className="block h-full w-full touch-none cursor-grab active:cursor-grabbing"
      />

      <HudBar
        weather={effectiveWeather}
        speed={speed}
        maxGeneration={state.maxGeneration}
        activeBots={state.bots.length}
        structureCount={state.structures.length}
        audioEnabled={audioEnabled}
        activePanel={activePanel}
        onChangeSpeed={setSpeed}
        onTogglePanel={handleTogglePanel}
        onToggleAudio={handleToggleAudio}
        onRecenter={handleRecenter}
        onOpenReset={() => setShowResetModal(true)}
      />

      {toast && (
        <Toast
          message={toast.message}
          tone={toast.tone}
          onDismiss={() => setToast(null)}
        />
      )}

      {activePanel === 'weather' && (
        <WeatherOverridePill
          weather={effectiveWeather}
          overrideMode={overrideMode}
          onSelectMode={handleSelectWeatherMode}
          onUseMyLocation={() => void handleUseMyLocation()}
          onRefreshLive={() => void refreshWeather(true)}
          onClose={() => setActivePanel(null)}
          locating={locating}
        />
      )}

      {activePanel === 'knowledge' && (
        <KnowledgeDrawer
          discoveredSeeds={state.discoveredSeeds}
          seedCounts={state.seedCollectionCounts}
          customSeeds={state.customSeeds ?? []}
          structures={state.structures}
          globalBuffLevel={state.globalBuffLevel ?? 0}
          filterBonus={state.filterBonus ?? 0}
          waterRetentionBonus={state.waterRetentionBonus ?? 0}
          bestBotSummary={
            bestBot
              ? {
                  lineageId: bestBot.lineageId,
                  generation: bestBot.generation,
                  fitness: bestBot.fitness,
                }
              : null
          }
          syncConfig={syncConfig}
          syncBusy={syncBusy}
          onImportSeeds={handleImportSeeds}
          onSaveSyncUrl={handleSaveSyncUrl}
          onClearSyncUrl={handleClearSyncUrl}
          onPullSheets={() => void handlePullSheets()}
          onPushSheets={() => void handlePushSheets()}
          onExportBestBrain={handleExportBestBrain}
          onImportBrainCheckpoint={handleImportBrainCheckpoint}
          onFeedback={(message, tone) => setToast({ message, tone })}
          onClose={() => setActivePanel(null)}
        />
      )}

      {activePanel === 'lineage' && (
        <LineageDrawer
          activeBots={state.bots}
          archive={state.lineageArchive}
          onInspectBot={(id) => {
            setSelectedBotId(id);
            setActivePanel(null);
          }}
          onClose={() => setActivePanel(null)}
        />
      )}

      {activePanel === 'timeline' && (
        <TimelineDrawer
          state={state}
          events={state.eventLog ?? []}
          baseline={ensureBaselineSnapshot(state)}
          exportBusy={exportBusy}
          onExportShareCard={() => void handleExportShareCard()}
          onClose={() => setActivePanel(null)}
        />
      )}

      {awayDigest && (
        <AwayDigestCard
          digest={awayDigest}
          onDismiss={() => setAwayDigest(null)}
          onOpenTimeline={() => setActivePanel('timeline')}
        />
      )}

      {selectedBot && (
        <BotInspector
          bot={selectedBot}
          weather={effectiveWeather}
          simTimeSec={state.simTimeSec}
          customSeeds={state.customSeeds}
          onExportCheckpoint={(bot) => handleExportBotCheckpoint(bot, 'terrarium_bot')}
          onClose={() => setSelectedBotId(null)}
        />
      )}

      {showResetModal && (
        <ResetModal
          onCancel={() => setShowResetModal(false)}
          onConfirm={handleConfirmReset}
        />
      )}
    </main>
  );
}
