import type { Entry, Mood } from '@/entities/entry/schema';
import { evaluateT0, type T0Options } from '@/ml/rules/t0';

/**
 * Калибровка T0 по меткам пользователя (TFD-1.11).
 *
 * «Согласие» — macro-среднее recall по классам настроения: T0 должен угадывать
 * каждое настроение, а не только частый «normal». Подсказки включаются только
 * при `labeled ≥ 20` и `agreement ≥ 0.70` (ADR-002 §Приёмка), иначе — выкл.
 */

export interface LabeledPrediction {
  readonly actual: Mood;
  readonly predicted: Mood | null;
}

/** Macro-согласие: среднее recall по классам, у которых есть метки. */
export function macroAgreement(pairs: readonly LabeledPrediction[]): number {
  const classes: readonly Mood[] = ['good', 'normal', 'terrible'];
  const recalls: number[] = [];
  for (const moodClass of classes) {
    const ofClass = pairs.filter((pair) => pair.actual === moodClass);
    if (ofClass.length === 0) continue;
    const correct = ofClass.filter((pair) => pair.predicted === moodClass).length;
    recalls.push(correct / ofClass.length);
  }
  return recalls.length === 0 ? 0 : recalls.reduce((sum, value) => sum + value, 0) / recalls.length;
}

export interface CalibrationResult {
  /** Записей с меткой настроения. */
  readonly labeled: number;
  /** Из них получили подсказку T0. */
  readonly hinted: number;
  /** Macro-согласие среди записей с подсказкой. */
  readonly agreement: number;
  /** Подсказки разрешены (данных достаточно и порог взят). */
  readonly enabled: boolean;
}

export const MIN_AGREEMENT = 0.7;
export const MIN_LABELED = 20;

/** Считает согласие T0 с метками пользователя по его записям. */
export function calibrate(entries: readonly Entry[], options: T0Options = {}): CalibrationResult {
  const pairs: LabeledPrediction[] = [];
  let hinted = 0;

  for (const entry of entries) {
    if (entry.mood === null) continue;
    const result = evaluateT0(entry.text, options);
    if (result.mood !== null) hinted += 1;
    pairs.push({ actual: entry.mood, predicted: result.mood });
  }

  const agreement = macroAgreement(pairs);
  const labeled = pairs.length;
  return {
    labeled,
    hinted,
    agreement,
    enabled: labeled >= MIN_LABELED && agreement >= MIN_AGREEMENT,
  };
}
