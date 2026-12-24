import { describe, expect, it } from 'vitest';
import { createInitialState, stepSimulation } from '../src/engine/simulation';
import {
  MAX_BUBBLE_THOUGHT_LEN,
  MAX_INSPECTOR_THOUGHT_LEN,
  MAX_VISIBLE_THOUGHT_BUBBLES,
  deriveBotThought,
  selectVisibleThoughtBubbles,
} from '../src/engine/thoughts';
import type { WeatherData } from '../src/engine/types';
import { createFallbackWeather, resolveEffectiveWeather } from '../src/engine/weather';

function makeWeather(mode: WeatherData['mode'] = 'auto', overrides?: Partial<WeatherData>): WeatherData {
  const base = createFallbackWeather();
  return {
    ...resolveEffectiveWeather(base, mode),
    ...overrides,
  };
}

describe('Live Thai Thought Engine (TASK-003)', () => {
  it('generates concise Thai thoughts for low energy / hungry state', () => {
    const state = createInitialState(() => 0.4);
    const bot = state.bots[0];
    bot.energy = 15;
    bot.seedsCollected = [];
    const thought = deriveBotThought(bot, { weather: makeWeather('clear_sun') });
    expect(thought.mood).toBe('hungry');
    expect(thought.bubble).toMatch(/[ก-๙]/);
    expect(thought.bubble.length).toBeLessThanOrEqual(MAX_BUBBLE_THOUGHT_LEN);
    expect(thought.detail.length).toBeLessThanOrEqual(MAX_INSPECTOR_THOUGHT_LEN);
  });

  it('reacts to heavy rain, high PM2.5, and deep night conditions', () => {
    const state = createInitialState(() => 0.4);
    const bot = state.bots[0];
    bot.energy = 85;
    bot.seedsCollected = [];

    const rain = deriveBotThought(bot, { weather: makeWeather('heavy_rain') });
    expect(rain.mood).toBe('rain');
    expect(rain.bubble).toMatch(/[ก-๙]/);
    expect(rain.bubble.length).toBeLessThanOrEqual(MAX_BUBBLE_THOUGHT_LEN);

    const smog = deriveBotThought(bot, { weather: makeWeather('high_pm25') });
    expect(smog.mood).toBe('pm25');
    expect(smog.bubble).toMatch(/[ก-๙]/);
    expect(smog.bubble.length).toBeLessThanOrEqual(MAX_BUBBLE_THOUGHT_LEN);

    const night = deriveBotThought(bot, { weather: makeWeather('deep_night') });
    expect(night.mood).toBe('night');
    expect(night.bubble).toMatch(/[ก-๙]/);
    expect(night.bubble.length).toBeLessThanOrEqual(MAX_BUBBLE_THOUGHT_LEN);
  });

  it('interpolates carried Knowledge Seed label cleanly', () => {
    const state = createInitialState(() => 0.4);
    const bot = state.bots[0];
    bot.energy = 85;
    bot.seedsCollected = ['moss'];

    const thought = deriveBotThought(bot, {
      weather: makeWeather('clear_sun'),
      recentAction: 'seed_pickup',
      seedIdOverride: 'moss',
    });
    expect(thought.mood).toBe('seed');
    expect(thought.bubble).toContain('Moss');
    expect(thought.bubble.length).toBeLessThanOrEqual(MAX_BUBBLE_THOUGHT_LEN);
  });

  it('produces Thai thoughts for building, upgrading, and Colab upgraded bots', () => {
    const state = createInitialState(() => 0.4);
    const bot = state.bots[0];
    bot.energy = 90;

    const build = deriveBotThought(bot, {
      weather: makeWeather('clear_sun'),
      recentAction: 'building',
    });
    expect(build.mood).toBe('build');
    expect(build.bubble).toMatch(/[ก-๙]/);

    const upgrade = deriveBotThought(bot, {
      weather: makeWeather('clear_sun'),
      recentAction: 'upgrading',
    });
    expect(upgrade.mood).toBe('upgrade');
    expect(upgrade.bubble).toMatch(/[ก-๙]/);

    bot.lineageId = 'Colab-Alpha-G2';
    bot.genome.lineageTag = 'Colab-Alpha';
    bot.seedsCollected = [];
    bot.lastActivation.meanHiddenAbs = 0.6;
    const colab = deriveBotThought(bot, {
      weather: makeWeather('clear_sun'),
      recentAction: 'idle',
    });
    expect(colab.mood).toBe('evolved');
    expect(colab.bubble).toMatch(/[ก-๙]/);
  });

  it('never returns more than 2 visible floating bubbles at any frame', () => {
    const state = createInitialState(() => 0.5);
    const weather = makeWeather('clear_sun');
    const selectedId = state.bots[0].id;

    for (let t = 0; t <= 20; t += 0.5) {
      const noSel = selectVisibleThoughtBubbles(state.bots, null, t, { weather, simTimeSec: t });
      expect(noSel.length).toBeLessThanOrEqual(1);

      const withSel = selectVisibleThoughtBubbles(state.bots, selectedId, t, { weather, simTimeSec: t });
      expect(withSel.length).toBeLessThanOrEqual(MAX_VISIBLE_THOUGHT_BUBBLES);
      expect(withSel.some((b) => b.botId === selectedId && b.isSelected)).toBe(true);
    }
  });

  it('populates thoughtText smoothly during simulation stepping', () => {
    const state = createInitialState(() => 0.4);
    const weather = makeWeather('clear_sun');
    for (let i = 0; i < 40; i++) {
      stepSimulation(state, 0.1, weather, () => 0.4);
    }
    for (const bot of state.bots) {
      expect(bot.thoughtText).toBeTruthy();
      expect(bot.thoughtText!.length).toBeLessThanOrEqual(MAX_BUBBLE_THOUGHT_LEN);
      expect(bot.thoughtText!).toMatch(/[ก-๙]/);
    }
  });
});
