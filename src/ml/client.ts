import type { Mood } from '@/entities/entry/schema';
import type { MlTier } from '@/ml/probe';
import {
  LOAD_TIMEOUT_MS,
  P95_SAMPLES,
  evaluateTiming,
  nextTier,
  runtimeForTier,
} from '@/ml/ladder';
import { PACKS } from '@/ml/packs';
import type { PackName } from '@/ml/packs';
import type { AnalyzeRequest, AnalyzeResponse, Prediction } from '@/ml/protocol';
import { evaluateT0, type T0Options } from '@/ml/rules/t0';
import { truncateForModel } from '@/ml/truncate';

/**
 * Оркестратор ML-анализа (TFD-2.2, ADR-002).
 *
 * Чистый слой над «движком» (Engine): не знает про Worker и transformers.js,
 * поэтому лестницу T2 → T1 → T0 и обрезку можно проверять юнит-тестами.
 * Движок — инъекция (`engine`); реальный адаптер над Worker — `createWorkerEngine`.
 */

export interface EngineRequest {
  readonly text: string;
  readonly packId: PackName;
  readonly device: 'webgpu' | 'wasm';
  readonly dtype: 'fp16' | 'q8';
}

export interface EngineResult {
  readonly predictions: readonly Prediction[];
  readonly loadMs: number;
  readonly inferMs: number;
}

/** Движок инференса: один вызов = один прогон модели. */
export type Engine = (request: EngineRequest) => Promise<EngineResult>;

export interface Provenance {
  readonly model?: string;
  readonly revision?: string;
  readonly dtype?: string;
  readonly device?: 'webgpu' | 'wasm';
  readonly truncated?: boolean;
}

export interface AnalyzeResult {
  readonly mood: Mood | null;
  readonly confidence: number;
  readonly source: 'rules' | 'model';
  readonly tier: MlTier;
  readonly provenance: Provenance;
  /** Причина спуска, если ступень упала (для `meta.mlState`). */
  readonly downgraded?: string;
}

export interface AnalyzeOptions {
  readonly tier: MlTier;
  readonly engine: Engine;
  readonly t0?: T0Options;
  /** Сколько прогонов на ступень для честного p95 (по умолчанию `P95_SAMPLES`). */
  readonly samples?: number;
}

/** Метка классификатора → настроение; `null` — метка не распознана. */
export function labelToMood(label: string): Mood | null {
  const normalized = label.toLowerCase();
  if (normalized.includes('pos')) return 'good';
  if (normalized.includes('neg')) return 'terrible';
  if (normalized.includes('neu')) return 'normal';
  return null;
}

/** Верхняя метка → настроение и уверенность; `null` — метки не распознаны. */
export function mapPredictions(
  predictions: readonly Prediction[],
): { readonly mood: Mood; readonly confidence: number } | null {
  let top: Prediction | null = null;
  for (const prediction of predictions) {
    if (top === null || prediction.score > top.score) top = prediction;
  }
  if (top === null) return null;
  const mood = labelToMood(top.label);
  if (mood === null) return null;
  return { mood, confidence: Math.min(1, Math.max(0, top.score)) };
}

/** p95 по выборам; `null` — прогонов меньше `P95_SAMPLES` (бюджета нет). */
function percentile95(values: readonly number[]): number | null {
  if (values.length < P95_SAMPLES) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1);
  return sorted[index] ?? null;
}

type ModelTier = 'T2' | 'T1';

type TierOutcome = { readonly result: AnalyzeResult } | { readonly downgrade: string };

/** Один прогон на заданной ступени с замером тайминга и спуском по бюджету. */
async function runModelTier(
  text: string,
  tier: ModelTier,
  options: AnalyzeOptions,
): Promise<TierOutcome> {
  const runtime = runtimeForTier(tier);
  if (runtime.packId === null || runtime.device === null || runtime.dtype === null) {
    return { downgrade: 'unconfigured-tier' };
  }
  const pack = PACKS[runtime.packId];
  const { text: input, truncated } = truncateForModel(text, pack.cap);
  const samples = Math.max(1, options.samples ?? P95_SAMPLES);

  const inferTimes: number[] = [];
  let first: EngineResult | null = null;
  let loadMs = 0;
  for (let run = 0; run < samples; run += 1) {
    const measured = await options.engine({
      text: input,
      packId: runtime.packId,
      device: runtime.device,
      dtype: runtime.dtype,
    });
    if (run === 0) {
      first = measured;
      loadMs = measured.loadMs;
    }
    inferTimes.push(measured.inferMs);
  }

  const firstInferMs = inferTimes[0] ?? 0;
  const decision = evaluateTiming({ loadMs, firstInferMs, p95Ms: percentile95(inferTimes) });
  if (decision.downgrade) return { downgrade: decision.reason ?? 'slow' };

  const mapped = first === null ? null : mapPredictions(first.predictions);
  if (mapped === null) return { downgrade: 'unmapped-labels' };

  return {
    result: {
      mood: mapped.mood,
      confidence: mapped.confidence,
      source: 'model',
      tier,
      provenance: {
        model: pack.modelId,
        revision: pack.revision,
        dtype: pack.manifestDtype,
        device: runtime.device,
        truncated,
      },
    },
  };
}

/**
 * Анализ текста по лестнице T2 → T1 → T0 (ADR-002).
 *
 * На каждой ступени — `samples` прогонов, проверка бюджета (`evaluateTiming`);
 * при спуске/ошибке — ступень ниже. Если модель недоступна совсем — T0-правила
 * (работают всегда, без весов и сети).
 */
export async function analyzeText(text: string, options: AnalyzeOptions): Promise<AnalyzeResult> {
  let tier: MlTier = options.tier;
  let downgraded: string | undefined;

  while (tier !== 'T0') {
    try {
      const outcome = await runModelTier(text, tier, options);
      if ('result' in outcome) {
        return downgraded === undefined ? outcome.result : { ...outcome.result, downgraded };
      }
      downgraded = outcome.downgrade;
    } catch (error) {
      downgraded = error instanceof Error ? error.message : 'engine-error';
    }
    tier = nextTier(tier);
  }

  // T0: правила работают всегда, без весов и сети.
  const cap = PACKS.mood.cap;
  const { text: input, truncated } = truncateForModel(text, cap);
  const rules = evaluateT0(input, options.t0 ?? {});
  return {
    mood: rules.mood,
    confidence: rules.confidence,
    source: 'rules',
    tier: 'T0',
    provenance: { truncated },
    ...(downgraded === undefined ? {} : { downgraded }),
  };
}

/** Минимальная поверхность Worker, которой достаточно адаптеру (для тестов). */
export interface WorkerLike {
  postMessage(message: AnalyzeRequest): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<AnalyzeResponse>) => void): void;
}

/**
 * Оборачивает `Worker` в `Engine`: сопоставляет ответ по `id` и навешивает
 * таймаут на запрос (защита от зависшей загрузки — ADR-002).
 */
export function createWorkerEngine(worker: WorkerLike, timeoutMs = LOAD_TIMEOUT_MS): Engine {
  let nextId = 1;
  const pending = new Map<
    number,
    {
      readonly resolve: (value: EngineResult) => void;
      readonly reject: (reason: Error) => void;
      readonly timer: ReturnType<typeof setTimeout>;
    }
  >();

  worker.addEventListener('message', (event) => {
    const response = event.data;
    const entry = pending.get(response.id);
    if (entry === undefined) return;
    pending.delete(response.id);
    clearTimeout(entry.timer);
    if (response.type === 'result') {
      entry.resolve({
        predictions: response.predictions,
        loadMs: response.loadMs,
        inferMs: response.inferMs,
      });
    } else {
      entry.reject(new Error(response.message));
    }
  });

  return (request) => {
    const id = nextId;
    nextId += 1;
    return new Promise<EngineResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('timeout'));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      worker.postMessage({
        type: 'analyze',
        id,
        text: request.text,
        packId: request.packId,
        device: request.device,
        dtype: request.dtype,
      });
    });
  };
}
