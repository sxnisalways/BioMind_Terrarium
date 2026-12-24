import type { WeatherData } from './types';

const PENTATONIC_HZ = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33];

export class AmbientSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private chimeTimer: number | null = null;
  private enabled = false;
  private currentRain = 0;

  isEnabled(): boolean {
    return this.enabled;
  }

  private ensureContext(): boolean {
    if (typeof window === 'undefined') return false;
    if (this.ctx) return true;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = 0.0;
      master.connect(ctx.destination);

      // Soft filtered white noise for gentle rain atmosphere
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const out = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        out[i] = Math.random() * 2 - 1;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 950;

      const rainGain = ctx.createGain();
      rainGain.gain.value = 0.0;

      noise.connect(filter);
      filter.connect(rainGain);
      rainGain.connect(master);
      noise.start();

      this.ctx = ctx;
      this.masterGain = master;
      this.rainGain = rainGain;
      return true;
    } catch {
      return false;
    }
  }

  setEnabled(next: boolean): boolean {
    this.enabled = next;
    if (!next) {
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
      }
      if (this.chimeTimer !== null) {
        window.clearInterval(this.chimeTimer);
        this.chimeTimer = null;
      }
      return false;
    }

    if (!this.ensureContext() || !this.ctx || !this.masterGain) {
      this.enabled = false;
      return false;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.masterGain.gain.setTargetAtTime(0.28, this.ctx.currentTime, 0.25);
    this.updateRainLevel(this.currentRain);
    this.playChime();

    if (this.chimeTimer === null) {
      this.chimeTimer = window.setInterval(() => {
        if (this.enabled && Math.random() < 0.72) {
          this.playChime();
        }
      }, 4200);
    }
    return true;
  }

  toggle(): boolean {
    return this.setEnabled(!this.enabled);
  }

  updateFromWeather(weather: WeatherData): void {
    this.currentRain = Math.max(0, Math.min(1, weather.precipitationMm / 12));
    this.updateRainLevel(this.currentRain);
  }

  private updateRainLevel(rainNorm: number): void {
    if (!this.ctx || !this.rainGain) return;
    const target = this.enabled ? 0.025 + rainNorm * 0.2 : 0;
    this.rainGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.4);
  }

  playChime(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    try {
      const freq = PENTATONIC_HZ[Math.floor(Math.random() * PENTATONIC_HZ.length)];
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const now = this.ctx.currentTime;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.11, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 2.5);
    } catch {
      // Ignore audio scheduling errors.
    }
  }

  playWelcomeChime(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const notes = [329.63, 392.0, 523.25];
    const baseTime = this.ctx.currentTime;
    notes.forEach((freq, idx) => {
      try {
        if (!this.ctx || !this.masterGain) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const startAt = baseTime + idx * 0.16;
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.exponentialRampToValueAtTime(0.09, startAt + 0.06);
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 1.8);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(startAt);
        osc.stop(startAt + 1.9);
      } catch {
        // Ignore audio scheduling errors.
      }
    });
  }

  dispose(): void {
    this.setEnabled(false);
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
