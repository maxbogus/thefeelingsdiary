import { useCallback, useEffect, useRef, useState } from 'react';
import type { Analysis, Entry, Mood } from '@/entities/entry/schema';
import { analyzeEntry } from '@/ml/analysis';
import type { Engine } from '@/ml/client';
import type { MlConsent } from '@/ml/consent';
import { readInferenceGuards } from '@/ml/guards';
import type { MlTier } from '@/ml/probe';
import type { T0Thresholds } from '@/ml/rules/t0';

/** «Пользователь перестал печатать» (ADR-002 «Триггер инференса»). */
export const IDLE_DELAY_MS = 2000;

export interface MoodHint {
  readonly mood: Mood;
  readonly source: 'rules' | 'model';
}

export interface UseMoodHintOptions {
  readonly entry: Entry;
  readonly consent: MlConsent | null;
  readonly tier: MlTier;
  /** Сохраняет кэш анализа в запись (не трогает текст и настроение). */
  readonly onAnalysis: (analysis: Analysis) => void;
  /** Пороги θ оценки T0 (TFD-3.4); `undefined` — пороги по умолчанию. */
  readonly thresholds?: T0Thresholds;
  /** Режим «не предлагать»: не показывать подсказку (TFD-3.4). */
  readonly noSuggest?: boolean;
}

export interface UseMoodHintResult {
  readonly hint: MoodHint | null;
  /** Прогрев движка (Фаза 6): по первому фокусу на тегах, только с согласием. */
  readonly warmup: () => void;
}

/**
 * Подсказка настроения по сохранённой версии текста (TFD-2.4).
 *
 * Анализ запускается только на idle после сохранения (не на keystroke) и
 * кэшируется по `sha256(text)+model+revision+dtype`: повторное открытие не
 * считает заново. Модель — только при согласии; иначе работает T0.
 */
export function useMoodHint({
  entry,
  consent,
  tier,
  onAnalysis,
  thresholds,
  noSuggest = false,
}: UseMoodHintOptions): UseMoodHintResult {
  const [hint, setHint] = useState<MoodHint | null>(null);

  // Свежие значения без пересоздания эффекта на каждый рендер: иначе анализ
  // перезапускался бы на каждом сохранении `analysis`/`onSave`.
  const onAnalysisRef = useRef(onAnalysis);
  const analysisRef = useRef(entry.analysis);
  useEffect(() => {
    onAnalysisRef.current = onAnalysis;
    analysisRef.current = entry.analysis;
  });

  // Воркер поднимается лениво и только когда реально нужна ступень модели.
  const engineRef = useRef<Promise<Engine> | null>(null);
  const ensureEngine = useCallback((): Promise<Engine> => {
    const existing = engineRef.current;
    if (existing !== null) return existing;
    // ONNX-воркер с ORT-рантаймом — отдельный ленивый чанк сборки; грузится
    // только после согласия и первого анализа, не на первый экран.
    const created = import('@/ml/engine').then((module) => module.createModelEngine());
    engineRef.current = created;
    return created;
  }, []);

  // Прогрев модели (Фаза 6): по первому фокусу на поле тегов, не на загрузке
  // страницы и только с согласием. Поднимает воркер заранее; веса грузятся при
  // первом инференсе.
  const warmup = useCallback((): void => {
    if (consent !== 'granted' || tier === 'T0') return;
    void ensureEngine().catch(() => undefined);
  }, [consent, tier, ensureEngine]);

  const text = entry.text;

  useEffect(() => {
    // Текст изменился — старая подсказка больше не актуальна.
    setHint(null);
    if (text.trim() === '') return undefined;

    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const guards = await readInferenceGuards();
          const result = await analyzeEntry({
            text,
            existing: analysisRef.current,
            consent,
            tier,
            guards,
            createEngine: ensureEngine,
            ...(thresholds === undefined ? {} : { t0: { thresholds } }),
          });
          if (cancelled || result === null) return;
          if (!result.cached) onAnalysisRef.current(result.analysis);
          if (!noSuggest && result.hintMood !== null) {
            setHint({ mood: result.hintMood, source: result.source });
          }
        } catch (error) {
          // Подсказка необязательна: сбой анализа не должен ломать редактор.
          console.warn('[ml] mood hint failed:', error);
        }
      })();
    }, IDLE_DELAY_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [text, consent, tier, ensureEngine, thresholds, noSuggest]);

  return { hint, warmup };
}
