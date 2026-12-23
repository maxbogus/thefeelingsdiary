import type { Analysis, Mood } from '@/entities/entry/schema';
import type { RawTag } from '@/entities/tag/schema';
import { analyzeText, type AnalyzeResult, type Engine } from '@/ml/client';
import type { MlConsent } from '@/ml/consent';
import { sha256Hex } from '@/ml/hash';
import { runtimeForTier } from '@/ml/ladder';
import { PACKS } from '@/ml/packs';
import type { MlTier } from '@/ml/probe';
import type { T0Options } from '@/ml/rules/t0';
import { extractRawTags } from '@/ml/tags';

/**
 * Анализ сохранённой версии записи с кэшем и guards (TFD-2.4, ADR-002).
 *
 * Слой чистый: движок, хэш, часы и guards инъектируются, поэтому кэш и спуск к
 * T0 проверяются юнит-тестами. Worker и DOM сюда не проникают — их поднимает
 * вызывающая сторона (`useMoodHint`).
 */

/** Референс модели в ключе кэша: `sha256(text)+model+revision+dtype`. */
export interface ModelRef {
  readonly model: string;
  readonly revision: string;
  readonly dtype: string;
}

/** Ожидаемый референс модели для ступени; `null` — T0 (правила, без весов). */
export function modelRefForTier(tier: MlTier): ModelRef | null {
  const runtime = runtimeForTier(tier);
  if (runtime.packId === null) return null;
  const pack = PACKS[runtime.packId];
  return { model: pack.modelId, revision: pack.revision, dtype: pack.manifestDtype };
}

/**
 * Свеж ли кэш анализа: тот же текст и, для модели, те же веса.
 *
 * Для T0 достаточно совпадения `textHash`: правила не зависят от весов, а
 * модель-анализ при выключенном паке пересчитывается заново как T0.
 */
export function isAnalysisFresh(
  analysis: Analysis | undefined,
  textHash: string,
  modelRef: ModelRef | null,
): analysis is Analysis {
  if (analysis === undefined) return false;
  if (analysis.textHash !== textHash) return false;
  if (modelRef === null) return analysis.source === 'rules';
  return (
    analysis.source === 'model' &&
    analysis.provenance.model === modelRef.model &&
    analysis.provenance.revision === modelRef.revision &&
    analysis.provenance.dtype === modelRef.dtype
  );
}

/** Guards инференса (ADR-002): видимость вкладки, трафик, батарея. */
export interface InferenceGuards {
  readonly tabVisible: boolean;
  readonly saveData: boolean;
  readonly batteryLow: boolean;
}

/**
 * Какая ступень реально запустится.
 *
 * `null` — не запускать (вкладка скрыта). T0 — если модель недопустима по
 * согласию/трафику/батарее; правила доступны всегда и весов не грузят.
 */
export function decideTier(
  consent: MlConsent | null,
  tier: MlTier,
  guards: InferenceGuards,
): MlTier | null {
  if (!guards.tabVisible) return null;
  const modelAllowed = consent === 'granted' && !guards.saveData && !guards.batteryLow;
  return modelAllowed ? tier : 'T0';
}

/** Мапит результат лестницы в поле `Entry.analysis` (кэш по версии текста). */
export function buildAnalysis(
  textHash: string,
  result: AnalyzeResult,
  now: Date,
  rawTags: readonly RawTag[] = [],
): Analysis {
  return {
    textHash,
    source: result.source,
    mood: result.mood,
    confidence: result.confidence,
    provenance: { ...result.provenance },
    createdAt: now.toISOString(),
    rawTags: [...rawTags],
  };
}

/** Пустой движок для T0: `analyzeText` на ступени T0 его не вызывает. */
const NOOP_ENGINE: Engine = () => Promise.resolve({ predictions: [], loadMs: 0, inferMs: 0 });

export interface AnalyzeEntryOptions {
  readonly text: string;
  readonly existing: Analysis | undefined;
  readonly consent: MlConsent | null;
  /** Ступень устройства из `meta.mlState`. */
  readonly tier: MlTier;
  readonly guards: InferenceGuards;
  /** Ленивая фабрика движка: воркер поднимается только для ступени модели. */
  readonly createEngine: () => Promise<Engine>;
  /** Контекст T0 (prior-сглаживание, прошлое настроение). */
  readonly t0?: T0Options;
  /** Часы для `createdAt`; в тестах — фиксированная дата. */
  readonly now?: () => Date;
  /** Инъекция хэша для тестов кэша; по умолчанию `sha256Hex`. */
  readonly hash?: (text: string) => Promise<string>;
  /** Сколько прогонов на ступень; для подсказки по сохранению — один. */
  readonly samples?: number;
}

export interface AnalyzeEntryResult {
  readonly analysis: Analysis;
  /** Настроение подсказки; `null` — сигнала нет (короткий текст без попадания). */
  readonly hintMood: Mood | null;
  readonly source: 'rules' | 'model';
  /** `true` — анализ взят из кэша, повторно не считался. */
  readonly cached: boolean;
  /** Сырые теги-кандидаты из тела (Фаза 3, ADR-008). */
  readonly rawTags: readonly RawTag[];
}

/**
 * Анализирует сохранённую версию записи с кэшем и guards (TFD-2.4).
 *
 * Возвращает `null`, когда считать нечего (пустой текст) или нельзя запускать
 * (скрытая вкладка). Движок-воркер создаётся лениво и только для ступени
 * модели — при выключенном паке остаётся T0-подсказка без загрузки весов.
 */
export async function analyzeEntry(
  options: AnalyzeEntryOptions,
): Promise<AnalyzeEntryResult | null> {
  const { text } = options;
  if (text.trim() === '') return null;

  const hash = options.hash ?? sha256Hex;
  const textHash = await hash(text);

  const tier = decideTier(options.consent, options.tier, options.guards);
  if (tier === null) return null;

  const existing = options.existing;
  const modelRef = modelRefForTier(tier);
  if (isAnalysisFresh(existing, textHash, modelRef)) {
    return {
      analysis: existing,
      hintMood: existing.mood,
      source: existing.source,
      cached: true,
      rawTags: existing.rawTags ?? extractRawTags(text),
    };
  }

  const engine = tier === 'T0' ? NOOP_ENGINE : await options.createEngine();
  const samples = options.samples ?? 1;
  const result = await analyzeText(
    text,
    options.t0 === undefined
      ? { tier, engine, samples }
      : { tier, engine, samples, t0: options.t0 },
  );
  const now = (options.now ?? (() => new Date()))();
  // Сырые теги извлекаются локально (правила) и кэшируются в analysis.rawTags.
  const rawTags = extractRawTags(text);
  return {
    analysis: buildAnalysis(textHash, result, now, rawTags),
    hintMood: result.mood,
    source: result.source,
    cached: false,
    rawTags,
  };
}
