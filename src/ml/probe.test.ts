import { describe, expect, it } from 'vitest';
import { makeProbe } from '@/ml/__fixtures__/probe';
import { benchmarkMatmul, decideTier, detectWebGpu, readCapabilities } from '@/ml/probe';

describe('decideTier: compute-лестница (TFD-1.12)', () => {
  it('быстрое устройство с WebGPU → T2 без причины спуска', () => {
    expect(decideTier(makeProbe())).toEqual({ tier: 'T2', downgraded: null });
  });

  it('saveData → T0 (экономия трафика несовместима с загрузкой весов)', () => {
    expect(decideTier(makeProbe({ saveData: true }))).toEqual({
      tier: 'T0',
      downgraded: 'save-data',
    });
  });

  it('медленная сеть 3g → T0', () => {
    expect(decideTier(makeProbe({ effectiveType: '3g' }))).toEqual({
      tier: 'T0',
      downgraded: 'network-slow',
    });
  });

  it('бенчмарк не отработал → T0 (скорость не доказана)', () => {
    expect(decideTier(makeProbe({ matmulMs: null }))).toEqual({
      tier: 'T0',
      downgraded: 'benchmark-failed',
    });
  });

  it('троттлинг CPU (matmul > 250 мс) → T0', () => {
    expect(decideTier(makeProbe({ matmulMs: 300 }))).toEqual({
      tier: 'T0',
      downgraded: 'matmul-slow',
    });
  });

  it('мало памяти (deviceMemory ≤ 4 ГиБ) → T1 (только tiny-пак)', () => {
    expect(decideTier(makeProbe({ deviceMemory: 4 }))).toEqual({
      tier: 'T1',
      downgraded: 'low-memory',
    });
  });

  it('мало ядер (hardwareConcurrency < 4) → T1', () => {
    expect(decideTier(makeProbe({ hardwareConcurrency: 2 }))).toEqual({
      tier: 'T1',
      downgraded: 'few-cores',
    });
  });

  it('нет WebGPU → T1', () => {
    expect(decideTier(makeProbe({ gpu: false }))).toEqual({ tier: 'T1', downgraded: 'no-webgpu' });
  });

  it('matmul в середине (80–250 мс) → T1', () => {
    expect(decideTier(makeProbe({ matmulMs: 150 }))).toEqual({
      tier: 'T1',
      downgraded: 'matmul-mid',
    });
  });
});

describe('detectWebGpu', () => {
  it('нет navigator.gpu → false', async () => {
    expect(await detectWebGpu({})).toBe(false);
  });

  it('requestAdapter вернул адаптер → true', async () => {
    expect(await detectWebGpu({ gpu: { requestAdapter: () => Promise.resolve({}) } })).toBe(true);
  });

  it('requestAdapter вернул null → false', async () => {
    expect(await detectWebGpu({ gpu: { requestAdapter: () => Promise.resolve(null) } })).toBe(
      false,
    );
  });

  it('requestAdapter бросает → false (не падаем на отказе)', async () => {
    const nav = { gpu: { requestAdapter: () => Promise.reject(new Error('denied')) } };
    expect(await detectWebGpu(nav)).toBe(false);
  });
});

describe('benchmarkMatmul', () => {
  it('возвращает конечное неотрицательное время', async () => {
    const ms = await benchmarkMatmul(8, 2);
    expect(ms).not.toBeNull();
    expect(ms).toBeGreaterThanOrEqual(0);
  });

  it('некорректные размеры → null', async () => {
    expect(await benchmarkMatmul(0, 1)).toBeNull();
    expect(await benchmarkMatmul(8, 0)).toBeNull();
  });
});

describe('readCapabilities (jsdom без WebGPU/NetworkInformation)', () => {
  it('возвращает фолбэки и считает матмул', async () => {
    const result = await readCapabilities();
    expect(result.gpu).toBe(false);
    expect(result.matmulMs).not.toBeNull();
    expect(result.saveData).toBeNull();
    expect(result.effectiveType).toBeNull();
  });
});
