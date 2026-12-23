import type { ReactElement } from 'react';
import type { Mood } from '@/entities/entry/schema';
import { MOODS, moodLabel } from '@/features/mood/moods';
import { t } from '@/i18n';

/**
 * Пикер настроения (TFD-1.6, TFD-1.7 review): чипы как у фильтра списка —
 * цвет живёт в точке, «Без настроения» — равноправное состояние.
 *
 * Механика та же, что у чипов фильтра: `aria-pressed`, тап по чипу выбирает,
 * повторный тап по активному снимает настройку (для настроения — в `null`).
 * Доступное имя — голый текст, без префикса «Фильтр:»: это намеренно отличает
 * пикер от фильтра (см. `ListFilters`).
 */
export interface MoodPickerProps {
  readonly value: Mood | null;
  readonly onChange: (mood: Mood | null) => void;
}

export function MoodPicker({ value, onChange }: MoodPickerProps): ReactElement {
  const options: readonly { readonly value: Mood | 'none'; readonly label: string }[] = [
    ...MOODS.map((mood) => ({ value: mood, label: moodLabel(mood) })),
    { value: 'none', label: t('mood.none') },
  ];

  return (
    <div className="mood" role="group" aria-label={t('mood.title')}>
      {options.map((option) => {
        const active = option.value === 'none' ? value === null : value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            className={`chip chip--${option.value}`}
            aria-pressed={active}
            onClick={() => {
              if (option.value === 'none') {
                onChange(null);
                return;
              }
              onChange(value === option.value ? null : option.value);
            }}
          >
            <span className="chip__dot" aria-hidden="true" />
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
