import type { ReactElement } from 'react';
import type { Mood } from '@/entities/entry/schema';
import { MOOD_LABELS } from '@/features/mood/moods';

/**
 * Подсказка настроения у редактора (TFD-2.4, US-8).
 *
 * Показывается только когда настроение не задано; источник (правила/модель)
 * подписан явно, чтобы пользователь понимал, откуда взялась догадка. Применение
 * — по кнопке: ручной выбор не перетирается автоматически.
 */
export interface MoodHintProps {
  readonly mood: Mood;
  readonly source: 'rules' | 'model';
  readonly onApply: () => void;
}

export function MoodHint({ mood, source, onApply }: MoodHintProps): ReactElement {
  return (
    <div className="mood-hint" role="status">
      <span className="mood-hint__text">Похоже на «{MOOD_LABELS[mood]}»</span>
      <span className="mood-hint__source">{source === 'model' ? 'модель' : 'правила'}</span>
      <button type="button" className="link mood-hint__apply" onClick={onApply}>
        Применить
      </button>
    </div>
  );
}
