import type { ReactElement } from 'react';
import type { Mood } from '@/entities/entry/schema';
import { MOODS } from '@/features/mood/moods';

/** Пикер настроения (TFD-1.6): три состояния одним касанием. */
export interface MoodPickerProps {
  readonly value: Mood | null;
  readonly onChange: (mood: Mood) => void;
}

export function MoodPicker({ value, onChange }: MoodPickerProps): ReactElement {
  return (
    <div className="mood" role="group" aria-label="Настроение">
      {MOODS.map(({ mood, label }) => (
        <button
          key={mood}
          type="button"
          className={`mood__button mood__button--${mood}`}
          aria-pressed={value === mood}
          onClick={() => {
            onChange(mood);
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
