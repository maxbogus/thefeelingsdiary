import { useCallback, useEffect, useRef, useState } from 'react';
import type { Analysis, Entry, Mood } from '@/entities/entry/schema';
import { analyzeEntry } from '@/ml/analysis';
import type { Engine } from '@/ml/client';
import type { MlConsent } from '@/ml/consent';
import { readInferenceGuards } from '@/ml/guards';
import type { MlTier } from '@/ml/probe';

/** «Пользователь перестал печатать» (ADR-002 «Триггер инференса»). */
export const IDLE_DELAY_MS = 2000;

/** Пустой движок: в прод-сборке ONNX-воркер не бандлится (бюджет WASM, ADR-003). */
const NOOP_ENGINE: Engine = () => Promise.resolve({ predictions: [], loadMs: 0, inferMs: 0 });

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
}

export interface UseMoodHintResult {
  readonly hint: MoodHint | null;
  /** Скрывает подсказку (например, после применения или ручного выбора). */
  readonly clearHint: () => void;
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
    // ONNX-воркер с wasm весит ≫ бюджета ADR-003, поэтому в прод-сборке он не
    // бандлится (`import.meta.env.DEV` вырезает ветку): там подсказка идёт на
    // T0-правилах, а модель подключается при хостинге wasm со своего origin.
    const created = import.meta.env.DEV
      ? import('@/ml/engine').then((module) => module.createModelEngine())
      : Promise.resolve(NOOP_ENGINE);
    engineRef.current = created;
    return created;
  }, []);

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
          });
          if (cancelled || result === null) return;
          if (!result.cached) onAnalysisRef.current(result.analysis);
          if (result.hintMood !== null) {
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
  }, [text, consent, tier, ensureEngine]);

  const clearHint = useCallback(() => {
    setHint(null);
  }, []);

  return { hint, clearHint };
}
