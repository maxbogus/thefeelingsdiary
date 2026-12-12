import type { ReactElement } from 'react';
import type { Mood } from '@/entities/entry/schema';
import { MOOD_LABELS } from '@/features/mood/moods';

/**
 * Подсказка настроения у редактора (TFD-2.4, US-8; дельта — TFD-2.12).
 *
 * Доступна всегда, когда есть сигнал, и работает в двух режимах:
 *  - настроение не выбрано: догадка «Похоже на «X»» + кнопка «Применить»;
 *    ручной выбор не перетирается автоматически, применение — по кнопке;
 *  - настроение выбрано: дельта между выбором пользователя и машинной
 *    оценкой — «Совпало с подсказкой: «X»» либо «Вы выбрали «Y», подсказка —
 *    «X»». Кнопки нет: менять выбор пользователя не на что.
 *
 * Источник (правила/модель) подписан явно, чтобы было понятно происхождение.
 */
export interface MoodHintProps {
  readonly mood: Mood;
  readonly source: 'rules' | 'model';
  /** Текущий выбор пользователя; `null` — ещё не выбран. */
  readonly selected: Mood | null;
  readonly onApply: () => void;
}

export function MoodHint({ mood, source, selected, onApply }: MoodHintProps): ReactElement {
  const sourceLabel = source === 'model' ? 'модель' : 'правила';

  // Настроение ещё не выбрано — показываем догадку с кнопкой применения.
  if (selected === null) {
    return (
      <div className="mood-hint" role="status">
        <span className="mood-hint__text">Похоже на «{MOOD_LABELS[mood]}»</span>
        <span className="mood-hint__source">{sourceLabel}</span>
        <button type="button" className="link mood-hint__apply" onClick={onApply}>
          Применить
        </button>
      </div>
    );
  }

  // Настроение выбрано — показываем дельту «своё ↔ машинное», без применения.
  const agree = selected === mood;
  return (
    <div className={`mood-hint${agree ? ' mood-hint--agree' : ' mood-hint--diff'}`} role="status">
      <span className="mood-hint__text">
        {agree
          ? `Совпало с подсказкой: «${MOOD_LABELS[mood]}»`
          : `Вы выбрали «${MOOD_LABELS[selected]}», подсказка — «${MOOD_LABELS[mood]}»`}
      </span>
      <span className="mood-hint__source">{sourceLabel}</span>
    </div>
  );
}
