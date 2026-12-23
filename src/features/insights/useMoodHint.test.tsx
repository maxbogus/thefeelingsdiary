import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyDoc, type Entry } from '@/entities/entry/schema';
import { IDLE_DELAY_MS, useMoodHint } from '@/features/insights/useMoodHint';
import { PACKS } from '@/ml/packs';

// Движок-воркер и хэш не поднимаем в тестах: важно, КОГДА зовётся движок.
const { engine, createModelEngine } = vi.hoisted(() => {
  const engine = vi.fn();
  const createModelEngine = vi.fn(() => engine);
  return { engine, createModelEngine };
});
vi.mock('@/ml/engine', () => ({ createModelEngine }));
vi.mock('@/ml/hash', () => ({
  sha256Hex: (text: string) => Promise.resolve(`hash-${String(text.length)}`),
}));

function makeEntry(text: string, overrides: Partial<Entry> = {}): Entry {
  return {
    id: 'e1',
    createdAt: '2026-12-11T09:00:00.000Z',
    updatedAt: '2026-12-11T09:00:00.000Z',
    title: '',
    mood: null,
    doc: emptyDoc(),
    text,
    ...overrides,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  engine.mockReset();
  createModelEngine.mockClear();
  engine.mockResolvedValue({
    predictions: [
      { label: 'positive', score: 0.9 },
      { label: 'neutral', score: 0.1 },
    ],
    loadMs: 10,
    inferMs: 5,
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useMoodHint (TFD-2.4)', () => {
  it('печать не вызывает инференс: анализ только после idle 2 с', async () => {
    const onAnalysis = vi.fn();
    const { rerender } = renderHook(
      ({ entry }) => useMoodHint({ entry, consent: 'granted', tier: 'T1', onAnalysis }),
      { initialProps: { entry: makeEntry('') } },
    );

    // «Печатаем»: каждые 500 мс новый текст; idle 2 с ни разу не наступает.
    for (let i = 1; i <= 10; i += 1) {
      rerender({ entry: makeEntry('слово '.repeat(i)) });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
    }
    expect(engine).not.toHaveBeenCalled();

    // Остановились — наступает idle 2 с → ровно один инференс.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(IDLE_DELAY_MS);
    });
    expect(engine).toHaveBeenCalledTimes(1);
  });

  it('повторное открытие с кэшем не поднимает воркер', async () => {
    const text = 'хороший день';
    const analysis = {
      textHash: `hash-${String(text.length)}`,
      source: 'model' as const,
      mood: 'good' as const,
      confidence: 0.9,
      provenance: {
        model: PACKS.mood.modelId,
        revision: PACKS.mood.revision,
        dtype: PACKS.mood.manifestDtype,
      },
      createdAt: '2026-12-11T09:00:00.000Z',
    };
    const onAnalysis = vi.fn();

    const { result } = renderHook(() =>
      useMoodHint({
        entry: makeEntry(text, { analysis }),
        consent: 'granted',
        tier: 'T1',
        onAnalysis,
      }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(IDLE_DELAY_MS);
    });

    expect(engine).not.toHaveBeenCalled();
    expect(onAnalysis).not.toHaveBeenCalled();
    expect(result.current.hint).toEqual({ mood: 'good', source: 'model' });
  });

  it('без согласия: T0-подсказка без воркера', async () => {
    const onAnalysis = vi.fn();
    renderHook(() =>
      useMoodHint({ entry: makeEntry('хороший день'), consent: null, tier: 'T1', onAnalysis }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(IDLE_DELAY_MS);
    });

    expect(engine).not.toHaveBeenCalled();
    expect(onAnalysis).toHaveBeenCalledTimes(1);
    expect(onAnalysis).toHaveBeenCalledWith(expect.objectContaining({ source: 'rules' }));
  });

  it('пустой текст не запускает анализ', async () => {
    const onAnalysis = vi.fn();
    renderHook(() =>
      useMoodHint({ entry: makeEntry('   '), consent: 'granted', tier: 'T1', onAnalysis }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(IDLE_DELAY_MS);
    });

    expect(engine).not.toHaveBeenCalled();
    expect(onAnalysis).not.toHaveBeenCalled();
  });

  it('warmup поднимает движок только с согласием и не на T0 (Фаза 6)', async () => {
    const { result } = renderHook(() =>
      useMoodHint({
        entry: makeEntry('текст'),
        consent: 'granted',
        tier: 'T1',
        onAnalysis: vi.fn(),
      }),
    );
    expect(createModelEngine).not.toHaveBeenCalled();

    await act(async () => {
      result.current.warmup();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(createModelEngine).toHaveBeenCalledTimes(1);
  });

  it('warmup без согласия и на T0 не грузит модель (Фаза 6)', async () => {
    const noConsent = renderHook(() =>
      useMoodHint({
        entry: makeEntry('текст'),
        consent: null,
        tier: 'T1',
        onAnalysis: vi.fn(),
      }),
    );
    await act(async () => {
      noConsent.result.current.warmup();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(createModelEngine).not.toHaveBeenCalled();

    const onT0 = renderHook(() =>
      useMoodHint({
        entry: makeEntry('текст'),
        consent: 'granted',
        tier: 'T0',
        onAnalysis: vi.fn(),
      }),
    );
    await act(async () => {
      onT0.result.current.warmup();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(createModelEngine).not.toHaveBeenCalled();
  });
});
