import type { MlTier } from '@/ml/probe';

/**
 * Runtime-конфигурация compute-лестницы (TFD-2.2, ADR-002).
 *
 * `probe.ts` решает, какая ступень (T2/T1/T0) выпала устройству. Этот модуль
 * отвечает на следующие вопросы: какой рантайм поднимать для ступени
 * (устройство/dtype/пак), как спускаться при таймаутах и когда считать
 * инференс «слишком медленным». Он намеренно чистый — без DOM, worker и сети,
 * чтобы лестницу можно было проверять юнит-тестами.
 */

/** Таймаут загрузки весов (ADR-002 «Спуск при аварии»). */
export const LOAD_TIMEOUT_MS = 120_000;
/** Таймаут первого инференса. */
export const FIRST_INFER_TIMEOUT_MS = 10_000;
/** Бюджет p95 инференса; медленнее — ступень ниже. */
export const P95_INFER_BUDGET_MS = 2_000;
/** Сколько прогонов нужно для честного p95. */
export const P95_SAMPLES = 5;

export type RuntimeDevice = 'webgpu' | 'wasm' | null;
/** dtype в терминах transformers.js (`fp16` для WebGPU, `q8` для WASM). */
export type RuntimeDtype = 'fp16' | 'q8' | null;
/** id пака из `models.manifest.json`. */
export type PackId = 'mood' | 'mood-fp16' | null;

export interface RuntimeConfig {
  readonly tier: MlTier;
  readonly device: RuntimeDevice;
  readonly dtype: RuntimeDtype;
  readonly packId: PackId;
}

/**
 * Ступень → рантайм. T2 поднимает WebGPU/fp16 (`mood-fp16`), T1 — WASM/q8
 * (`mood`), T0 модель не грузит вовсе (только правила).
 */
export function runtimeForTier(tier: MlTier): RuntimeConfig {
  switch (tier) {
    case 'T2':
      return { tier, device: 'webgpu', dtype: 'fp16', packId: 'mood-fp16' };
    case 'T1':
      return { tier, device: 'wasm', dtype: 'q8', packId: 'mood' };
    case 'T0':
      return { tier, device: null, dtype: null, packId: null };
  }
}

/** Следующая (нижняя) ступень при аварии: T2 → T1 → T0 → T0. */
export function nextTier(tier: MlTier): MlTier {
  return tier === 'T2' ? 'T1' : 'T0';
}

export interface InferenceTiming {
  /** Время загрузки весов, мс. */
  readonly loadMs: number;
  /** Время первого инференса, мс. */
  readonly firstInferMs: number;
  /** p95 первых `P95_SAMPLES` прогонов; `null` — замеров меньше порога. */
  readonly p95Ms: number | null;
}

export type DowngradeReason = 'load-timeout' | 'first-infer-timeout' | 'slow-p95' | null;

export interface DowngradeDecision {
  readonly downgrade: boolean;
  /** Причина спуска; `null` — ступень остаётся. */
  readonly reason: DowngradeReason;
}

/**
 * Решает, спускать ли ступень по замерам (ADR-002 «Спуск при аварии»).
 *
 * Порядок проверок задаёт приоритет причины: сначала загрузка, затем первый
 * инференс, затем устойчивый p95.
 */
export function evaluateTiming(timing: InferenceTiming): DowngradeDecision {
  if (timing.loadMs > LOAD_TIMEOUT_MS) return { downgrade: true, reason: 'load-timeout' };
  if (timing.firstInferMs > FIRST_INFER_TIMEOUT_MS) {
    return { downgrade: true, reason: 'first-infer-timeout' };
  }
  if (timing.p95Ms !== null && timing.p95Ms > P95_INFER_BUDGET_MS) {
    return { downgrade: true, reason: 'slow-p95' };
  }
  return { downgrade: false, reason: null };
}
