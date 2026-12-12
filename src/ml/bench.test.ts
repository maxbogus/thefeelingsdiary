import { describe, expect, it } from 'vitest';
import type { Engine } from '@/ml/client';
import {
  BENCH_LENGTHS,
  LIVE_HINT_T_FIXED_BUDGET_MS,
  decideLiveHints,
  formatBenchMarkdown,
  linearFit,
  percentile,
  runBench,
  runBenchLength,
  syntheticText,
  type BenchRequest,
} from '@/ml/bench';

/** Движок-заглушка: inferMs = base + perToken·длина (детерминированно). */
function fakeEngine(base: number, perToken: number): Engine {
  return (request) =>
    Promise.resolve({
      predictions: [{ label: 'LABEL_0', score: 0.9 }],
      loadMs: 0,
      inferMs: base + perToken * request.text.length,
    });
}

const REQUEST: BenchRequest = { device: 'wasm', dtype: 'q8', packId: 'mood' };

describe('syntheticText (TFD-2.5)', () => {
  it('ровно заданная длина, пусто на 0, детерминизм', () => {
    expect(syntheticText(30)).toHaveLength(30);
    expect(syntheticText(0)).toBe('');
    expect(syntheticText(650)).toBe(syntheticText(650));
  });
});

describe('percentile', () => {
  it('nearest-rank по возрастанию', () => {
    expect(percentile([], 50)).toBe(0);
    expect(percentile([10, 20, 30, 40, 50], 50)).toBe(30);
    expect(percentile([10, 20, 30, 40, 50], 95)).toBe(50);
  });
});

describe('linearFit', () => {
  it('восстанавливает наклон и свободный член', () => {
    const fit = linearFit([
      { x: 0, y: 40 },
      { x: 100, y: 60 },
    ]);
    expect(fit.intercept).toBeCloseTo(40, 5);
    expect(fit.slope).toBeCloseTo(0.2, 5);
  });

  it('одна точка — свободный член без наклона', () => {
    expect(linearFit([{ x: 5, y: 7 }])).toEqual({ intercept: 7, slope: 0 });
    expect(linearFit([])).toEqual({ intercept: 0, slope: 0 });
  });
});

describe('decideLiveHints (ADR-002)', () => {
  it('граница 80 мс включительно — live вкл, выше — выкл', () => {
    expect(decideLiveHints(LIVE_HINT_T_FIXED_BUDGET_MS).liveHints).toBe(true);
    expect(decideLiveHints(LIVE_HINT_T_FIXED_BUDGET_MS + 0.1).liveHints).toBe(false);
  });
});

describe('runBenchLength', () => {
  it('делает samples прогонов, считает cold/p50/p95', async () => {
    const result = await runBenchLength(fakeEngine(30, 0), REQUEST, 170, 5);
    expect(result.length).toBe(170);
    expect(result.runsMs).toHaveLength(5);
    expect(result.coldMs).toBe(30);
    expect(result.p50Ms).toBe(30);
    expect(result.p95Ms).toBe(30);
  });
});

describe('runBench', () => {
  it('по всем длинам восстанавливает t_fixed/t_per_token и вердикт', async () => {
    const summary = await runBench(fakeEngine(40, 0.02), REQUEST);
    expect(summary.points.map((point) => point.length)).toEqual([...BENCH_LENGTHS]);
    expect(summary.tFixedMs).toBeCloseTo(40, 3);
    expect(summary.tPerTokenMs).toBeCloseTo(0.02, 5);
    expect(summary.liveHints).toBe(true);
  });

  it('медленный t_fixed выключает live-подсказки', async () => {
    const summary = await runBench(fakeEngine(120, 0.02), REQUEST);
    expect(summary.liveHints).toBe(false);
  });
});

describe('formatBenchMarkdown', () => {
  it('содержит таблицу, мету и вердикт', async () => {
    const summary = await runBench(fakeEngine(40, 0.02), REQUEST);
    const md = formatBenchMarkdown(summary, { date: '2026-12-12', config: 'WASM q8' });
    expect(md).toContain('| Длина');
    expect(md).toContain('Конфигурация: WASM q8');
    expect(md).toContain('t_fixed');
    expect(md).toContain('live-подсказки вкл');
  });
});
