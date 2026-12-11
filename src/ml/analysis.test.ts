import { describe, expect, it, vi } from 'vitest';
import { AnalysisSchema, type Analysis } from '@/entities/entry/schema';
import {
  analyzeEntry,
  buildAnalysis,
  decideTier,
  isAnalysisFresh,
  modelRefForTier,
  type InferenceGuards,
  type ModelRef,
} from '@/ml/analysis';
import type { Engine } from '@/ml/client';
import { PACKS } from '@/ml/packs';

const GUARDS_OK: InferenceGuards = { tabVisible: true, saveData: false, batteryLow: false };
const NOW = (): Date => new Date('2026-12-11T00:00:00.000Z');

/** Движок, который быстро отвечает заданными предсказаниями. */
function fastEngine(label: string, score: number): Engine {
  return () =>
    Promise.resolve({
      predictions: [
        { label, score },
        { label: 'neutral', score: Math.max(0, 1 - score) },
      ],
      loadMs: 100,
      inferMs: 50,
    });
}

function makeAnalysis(overrides: Partial<Analysis> = {}): Analysis {
  return {
    textHash: 'hash-1',
    source: 'model',
    mood: 'good',
    confidence: 0.9,
    provenance: { model: 'm', revision: 'r', dtype: 'int8' },
    createdAt: NOW().toISOString(),
    ...overrides,
  };
}

describe('modelRefForTier (TFD-2.4)', () => {
  it('T0 — без весов (null)', () => {
    expect(modelRefForTier('T0')).toBeNull();
  });

  it('T1 — WASM/int8, T2 — WebGPU/fp16 из паков', () => {
    expect(modelRefForTier('T1')).toEqual({
      model: PACKS.mood.modelId,
      revision: PACKS.mood.revision,
      dtype: 'int8',
    });
    expect(modelRefForTier('T2')).toEqual({
      model: PACKS['mood-fp16'].modelId,
      revision: PACKS['mood-fp16'].revision,
      dtype: 'fp16',
    });
  });
});

describe('isAnalysisFresh (TFD-2.4)', () => {
  const ref: ModelRef = { model: 'm', revision: 'r', dtype: 'int8' };

  it('тот же текст и модель → свежо', () => {
    expect(isAnalysisFresh(makeAnalysis(), 'hash-1', ref)).toBe(true);
  });

  it('другой текст → не свежо', () => {
    expect(isAnalysisFresh(makeAnalysis(), 'hash-2', ref)).toBe(false);
  });

  it('смена модели/ревизии/dtype инвалидирует', () => {
    expect(isAnalysisFresh(makeAnalysis(), 'hash-1', { ...ref, revision: 'r2' })).toBe(false);
    expect(isAnalysisFresh(makeAnalysis(), 'hash-1', { ...ref, dtype: 'fp16' })).toBe(false);
    expect(isAnalysisFresh(makeAnalysis(), 'hash-1', { ...ref, model: 'm2' })).toBe(false);
  });

  it('модель-анализ при T0 (modelRef=null) не свеж — пересчёт правилами', () => {
    expect(isAnalysisFresh(makeAnalysis({ source: 'model' }), 'hash-1', null)).toBe(false);
    expect(isAnalysisFresh(makeAnalysis({ source: 'rules', provenance: {} }), 'hash-1', null)).toBe(
      true,
    );
  });

  it('undefined → не свежо', () => {
    expect(isAnalysisFresh(undefined, 'hash-1', ref)).toBe(false);
  });
});

describe('decideTier (TFD-2.4 guards)', () => {
  it('без согласия → T0 (T0-подсказка остаётся)', () => {
    expect(decideTier(null, 'T1', GUARDS_OK)).toBe('T0');
    expect(decideTier('refused', 'T1', GUARDS_OK)).toBe('T0');
    expect(decideTier('disabled', 'T1', GUARDS_OK)).toBe('T0');
  });

  it('согласие + guards в норме → ступень устройства', () => {
    expect(decideTier('granted', 'T2', GUARDS_OK)).toBe('T2');
    expect(decideTier('granted', 'T0', GUARDS_OK)).toBe('T0');
  });

  it('saveData / низкая батарея → T0', () => {
    expect(decideTier('granted', 'T1', { ...GUARDS_OK, saveData: true })).toBe('T0');
    expect(decideTier('granted', 'T1', { ...GUARDS_OK, batteryLow: true })).toBe('T0');
  });

  it('вкладка скрыта → не запускать (null)', () => {
    expect(decideTier('granted', 'T2', { ...GUARDS_OK, tabVisible: false })).toBeNull();
  });
});

describe('analyzeEntry (TFD-2.4)', () => {
  it('пустой текст → null, движок не создаётся', async () => {
    const createEngine = vi.fn();
    const result = await analyzeEntry({
      text: '   ',
      existing: undefined,
      consent: 'granted',
      tier: 'T1',
      guards: GUARDS_OK,
      createEngine,
      now: NOW,
    });
    expect(result).toBeNull();
    expect(createEngine).not.toHaveBeenCalled();
  });

  it('скрытая вкладка → null', async () => {
    const createEngine = vi.fn();
    const result = await analyzeEntry({
      text: 'хороший день',
      existing: undefined,
      consent: 'granted',
      tier: 'T1',
      guards: { ...GUARDS_OK, tabVisible: false },
      createEngine,
      now: NOW,
    });
    expect(result).toBeNull();
    expect(createEngine).not.toHaveBeenCalled();
  });

  it('без согласия: T0-подсказка, воркер не поднимается', async () => {
    const createEngine = vi.fn();
    const result = await analyzeEntry({
      text: 'ужасный день',
      existing: undefined,
      consent: null,
      tier: 'T1',
      guards: GUARDS_OK,
      createEngine,
      now: NOW,
      hash: () => Promise.resolve('H'),
    });
    expect(createEngine).not.toHaveBeenCalled();
    expect(result?.source).toBe('rules');
    expect(result?.cached).toBe(false);
    expect(AnalysisSchema.safeParse(result?.analysis).success).toBe(true);
  });

  it('кэш-хит не считает заново и не поднимает движок', async () => {
    const createEngine = vi.fn().mockResolvedValue(fastEngine('positive', 0.9));
    const hash = (): Promise<string> => Promise.resolve('H');

    const first = await analyzeEntry({
      text: 'хороший день',
      existing: undefined,
      consent: 'granted',
      tier: 'T1',
      guards: GUARDS_OK,
      createEngine,
      hash,
      now: NOW,
    });
    expect(first?.cached).toBe(false);
    expect(createEngine).toHaveBeenCalledTimes(1);

    const second = await analyzeEntry({
      text: 'хороший день',
      existing: first?.analysis,
      consent: 'granted',
      tier: 'T1',
      guards: GUARDS_OK,
      createEngine,
      hash,
      now: NOW,
    });
    expect(second?.cached).toBe(true);
    expect(second?.analysis).toBe(first?.analysis);
    expect(createEngine).toHaveBeenCalledTimes(1);
  });

  it('смена текста инвалидирует кэш и пересчитывает', async () => {
    const createEngine = vi.fn().mockResolvedValue(fastEngine('negative', 0.8));
    const first = await analyzeEntry({
      text: 'хороший день',
      existing: undefined,
      consent: 'granted',
      tier: 'T1',
      guards: GUARDS_OK,
      createEngine,
      now: NOW,
      hash: () => Promise.resolve('H1'),
    });
    const second = await analyzeEntry({
      text: 'плохой день',
      existing: first?.analysis,
      consent: 'granted',
      tier: 'T1',
      guards: GUARDS_OK,
      createEngine,
      now: NOW,
      hash: () => Promise.resolve('H2'),
    });
    expect(second?.cached).toBe(false);
    expect(createEngine).toHaveBeenCalledTimes(2);
  });

  it('T0-анализ переиспользуется при повторном открытии', async () => {
    const createEngine = vi.fn();
    const hash = (): Promise<string> => Promise.resolve('H');
    const first = await analyzeEntry({
      text: 'ужасный день',
      existing: undefined,
      consent: null,
      tier: 'T1',
      guards: GUARDS_OK,
      createEngine,
      hash,
      now: NOW,
    });
    expect(first?.source).toBe('rules');

    const second = await analyzeEntry({
      text: 'ужасный день',
      existing: first?.analysis,
      consent: null,
      tier: 'T1',
      guards: GUARDS_OK,
      createEngine,
      hash,
      now: NOW,
    });
    expect(second?.cached).toBe(true);
    expect(createEngine).not.toHaveBeenCalled();
  });
});

describe('buildAnalysis (TFD-2.4)', () => {
  it('мапит результат лестницы в валидный Analysis', () => {
    const result = {
      mood: 'good' as const,
      confidence: 0.9,
      source: 'rules' as const,
      tier: 'T0' as const,
      provenance: { truncated: false },
    };
    const analysis = buildAnalysis('H', result, NOW());
    expect(AnalysisSchema.safeParse(analysis).success).toBe(true);
    expect(analysis.source).toBe('rules');
    expect(analysis.mood).toBe('good');
    expect(analysis.textHash).toBe('H');
    expect(analysis.createdAt).toBe('2026-12-11T00:00:00.000Z');
  });
});
