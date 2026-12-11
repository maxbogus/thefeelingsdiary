import { describe, expect, it } from 'vitest';
import {
  FIRST_INFER_TIMEOUT_MS,
  LOAD_TIMEOUT_MS,
  P95_INFER_BUDGET_MS,
  evaluateTiming,
  nextTier,
  runtimeForTier,
} from '@/ml/ladder';

describe('compute ladder runtime (TFD-2.2)', () => {
  it('каждая ступень → устройство/dtype/пак', () => {
    expect(runtimeForTier('T2')).toEqual({
      tier: 'T2',
      device: 'webgpu',
      dtype: 'fp16',
      packId: 'mood-fp16',
    });
    expect(runtimeForTier('T1')).toEqual({
      tier: 'T1',
      device: 'wasm',
      dtype: 'q8',
      packId: 'mood',
    });
    expect(runtimeForTier('T0')).toEqual({ tier: 'T0', device: null, dtype: null, packId: null });
  });

  it('спуск T2 → T1 → T0 → T0', () => {
    expect(nextTier('T2')).toBe('T1');
    expect(nextTier('T1')).toBe('T0');
    expect(nextTier('T0')).toBe('T0');
  });

  it('таймаут загрузки → спуск с причиной load-timeout', () => {
    expect(evaluateTiming({ loadMs: LOAD_TIMEOUT_MS + 1, firstInferMs: 1, p95Ms: null })).toEqual({
      downgrade: true,
      reason: 'load-timeout',
    });
  });

  it('медленный первый инференс → first-infer-timeout', () => {
    expect(
      evaluateTiming({ loadMs: 1, firstInferMs: FIRST_INFER_TIMEOUT_MS + 1, p95Ms: null }),
    ).toEqual({ downgrade: true, reason: 'first-infer-timeout' });
  });

  it('медленный p95 → slow-p95', () => {
    expect(evaluateTiming({ loadMs: 1, firstInferMs: 1, p95Ms: P95_INFER_BUDGET_MS + 1 })).toEqual({
      downgrade: true,
      reason: 'slow-p95',
    });
  });

  it('нормальные замеры — без спуска', () => {
    expect(evaluateTiming({ loadMs: 1000, firstInferMs: 200, p95Ms: 500 })).toEqual({
      downgrade: false,
      reason: null,
    });
  });

  it('нет p95 (меньше 5 прогонов) не спускает по скорости', () => {
    expect(evaluateTiming({ loadMs: 1000, firstInferMs: 200, p95Ms: null })).toEqual({
      downgrade: false,
      reason: null,
    });
  });
});
