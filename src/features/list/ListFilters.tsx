import { useState, type ReactElement } from 'react';
import {
  EMPTY_FILTER,
  isFilterActive,
  PERIOD_LABELS,
  type EntryFilter,
  type MoodFilter,
  type PeriodFilter,
} from '@/entities/entry/filter';
import { MOODS } from '@/features/mood/moods';

/**
 * Фильтры списка (TFD-1.31).
 *
 * Чипы намеренно нейтральные (цвет живёт в точке), а не цветные пилюли, как у
 * `MoodPicker`: «Хорошо» здесь фильтрует список, а не создаёт запись, и эти два
 * действия не должны выглядеть одинаково.
 */

const PERIODS: readonly PeriodFilter[] = ['all', 'month', 'year'];

const MOOD_FILTERS: readonly { readonly value: MoodFilter; readonly label: string }[] = [
  ...MOODS.map(({ mood, label }) => ({ value: mood, label })),
  { value: 'none', label: 'Без настроения' },
];

export interface ListFiltersProps {
  readonly filter: EntryFilter;
  readonly onChange: (filter: EntryFilter) => void;
  /** Сколько строк попало в окно отрисовки. */
  readonly shown: number;
  /** Сколько записей прошло фильтр. */
  readonly total: number;
}

export function ListFilters({ filter, onChange, shown, total }: ListFiltersProps): ReactElement {
  // Свёрнут по умолчанию (TFD-2.16): фильтр не отнимает высоту у ленты, пока
  // пользователь сам его не раскроет. Состояние живёт только в сессии.
  const [open, setOpen] = useState(false);
  const active = isFilterActive(filter);

  const toggleMood = (value: MoodFilter): void => {
    const already = filter.moods.includes(value);
    const moods = already
      ? filter.moods.filter((mood) => mood !== value)
      : [...filter.moods, value];
    onChange({ ...filter, moods });
  };

  const countLabel =
    shown < total ? `Показано ${String(shown)} из ${String(total)}` : `Записей: ${String(total)}`;

  return (
    <section className={`filters${open ? '' : ' filters--collapsed'}`} aria-label="Фильтры">
      <div className="filters__head">
        <button
          type="button"
          className="filters__toggle"
          aria-expanded={open}
          aria-controls="filters-body"
          onClick={() => {
            setOpen((value) => !value);
          }}
        >
          <span className="filters__toggle-label">Фильтры</span>
          <span className="filters__chevron" aria-hidden="true">
            {open ? '▴' : '▾'}
          </span>
        </button>
        {active ? <span className="filters__flag">фильтр</span> : null}
        <p className="filters__count">{countLabel}</p>
      </div>

      <div className="filters__body" id="filters-body">
        <div className="filters__row" role="group" aria-label="Фильтр по настроению">
          {MOOD_FILTERS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              className={`chip chip--${value}`}
              aria-label={`Фильтр: ${label}`}
              aria-pressed={filter.moods.includes(value)}
              onClick={() => {
                toggleMood(value);
              }}
            >
              <span className="chip__dot" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        <div className="filters__row">
          <select
            className="filters__period"
            aria-label="Период"
            value={filter.period}
            onChange={(event) => {
              onChange({ ...filter, period: event.target.value as PeriodFilter });
            }}
          >
            {PERIODS.map((period) => (
              <option key={period} value={period}>
                {PERIOD_LABELS[period]}
              </option>
            ))}
          </select>

          {active ? (
            <button
              type="button"
              className="link"
              onClick={() => {
                onChange(EMPTY_FILTER);
              }}
            >
              Сбросить
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
