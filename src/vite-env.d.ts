/// <reference types="vite/client" />

export interface BioMindDebugBridge {
  getTickCount: () => number;
  getDpr: () => number;
  getCanvasInfo: () => {
    cssWidth: number;
    cssHeight: number;
    pixelWidth: number;
    pixelHeight: number;
    dpr: number;
  };
  getBotScreenCoords: () => Array<{
    id: string;
    lineageId: string;
    x: number;
    y: number;
    radius: number;
  }>;
  getStateSummary: () => {
    activeBots: number;
    maxGeneration: number;
    structures: number;
    lineageArchiveCount: number;
    waterLevel: number;
    simTimeSec: number;
    weatherOverride: string;
    speed: number;
    tickCount: number;
    corruptedRecovered: boolean;
    customSeedsCount: number;
    sporesCount: number;
  };
  getCameraState: () => { x: number; y: number; zoom: number };
  forceSave: () => boolean;
  getEventLogSummary: () => {
    count: number;
    hasBaseline: boolean;
    lastEventTh: string | null;
    milestoneCount: number;
  };
  simulateAwayReturn: (elapsedMs?: number) => {
    triggered: boolean;
    hasMilestone: boolean;
    durationTh: string | null;
    highlightsCount: number;
  };
  generateShareCard: () => Promise<{
    width: number;
    height: number;
    hasBlob: boolean;
    dataUrlLength: number;
    filename: string;
  }>;
}

declare global {
  interface Window {
    __BIOMIND_DEBUG__?: BioMindDebugBridge;
  }
}
