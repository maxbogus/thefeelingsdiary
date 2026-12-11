import { describe, expect, it } from 'vitest';
import {
  analyzeText,
  createWorkerEngine,
  labelToMood,
  mapPredictions,
  type Engine,
  type WorkerLike,
} from '@/ml/client';
import type { AnalyzeRequest, AnalyzeResponse } from '@/ml/protocol';

/** Движок, который всегда быстро отвечает заданными предсказаниями. */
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

describe('mapPredictions / labelToMood', () => {
  it('верхняя метка → настроение и уверенность', () => {
    expect(
      mapPredictions([
        { label: 'positive', score: 0.9 },
        { label: 'negative', score: 0.1 },
      ]),
    ).toEqual({ mood: 'good', confidence: 0.9 });
  });

  it('метки классов', () => {
    expect(labelToMood('negative')).toBe('terrible');
    expect(labelToMood('neutral')).toBe('normal');
    expect(labelToMood('LABEL_0')).toBeNull();
    expect(mapPredictions([{ label: 'LABEL_0', score: 0.9 }])).toBeNull();
  });
});

describe('analyzeText — лестница (TFD-2.2)', () => {
  it('T2 успех: модель, provenance fp16/webgpu, без спуска', async () => {
    const result = await analyzeText('хороший день', {
      tier: 'T2',
      engine: fastEngine('positive', 0.9),
      samples: 1,
    });

    expect(result).toMatchObject({
      source: 'model',
      tier: 'T2',
      mood: 'good',
      confidence: 0.9,
      provenance: { device: 'webgpu', dtype: 'fp16', truncated: false },
    });
    expect(result.downgraded).toBeUndefined();
  });

  it('T2 падает по таймауту загрузки → T1 успех с причиной', async () => {
    let call = 0;
    const engine: Engine = () => {
      call += 1;
      // Первые 5 вызовов (ступень T2) — медленная загрузка, дальше (T1) — быстро.
      const loadMs = call <= 5 ? 200_000 : 100;
      return Promise.resolve({
        predictions: [{ label: 'positive', score: 0.9 }],
        loadMs,
        inferMs: 50,
      });
    };

    const result = await analyzeText('хороший день', { tier: 'T2', engine, samples: 5 });

    expect(result.tier).toBe('T1');
    expect(result.source).toBe('model');
    expect(result.downgraded).toBe('load-timeout');
    expect(result.provenance).toMatchObject({ device: 'wasm', dtype: 'int8' });
  });

  it('движок недоступен → T0 правила, без падения', async () => {
    const engine: Engine = () => Promise.reject(new Error('no model'));
    const result = await analyzeText('обожаю этот хороший день', { tier: 'T1', engine });

    expect(result.source).toBe('rules');
    expect(result.tier).toBe('T0');
    expect(['good', 'normal', 'terrible']).toContain(result.mood);
    expect(result.downgraded).toBe('no model');
  });

  it('сверх cap → provenance.truncated=true', async () => {
    const result = await analyzeText('a'.repeat(3000), {
      tier: 'T1',
      engine: fastEngine('neutral', 0.6),
      samples: 1,
    });
    expect(result.provenance.truncated).toBe(true);
  });
});

describe('createWorkerEngine (TFD-2.2)', () => {
  it('сопоставляет ответ по id и резолвит результат', async () => {
    let listener: ((event: MessageEvent<AnalyzeResponse>) => void) | null = null;
    const worker: WorkerLike = {
      postMessage: (message: AnalyzeRequest) => {
        const response: AnalyzeResponse = {
          type: 'result',
          id: message.id,
          predictions: [{ label: 'positive', score: 0.8 }],
          loadMs: 10,
          inferMs: 5,
        };
        queueMicrotask(() => {
          listener?.({ data: response } as unknown as MessageEvent<AnalyzeResponse>);
        });
      },
      addEventListener: (_type, next) => {
        listener = next;
      },
    };

    const engine = createWorkerEngine(worker, 1000);
    const result = await engine({ text: 'x', packId: 'mood', device: 'wasm', dtype: 'q8' });

    expect(result.predictions[0]?.label).toBe('positive');
    expect(result.loadMs).toBe(10);
  });
});
