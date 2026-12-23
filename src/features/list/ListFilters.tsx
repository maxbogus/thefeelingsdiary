import { useState, type ReactElement } from 'react';
import {
  EMPTY_FILTER,
  isFilterActive,
  periodLabel,
  type EntryFilter,
  type MoodFilter,
  type PeriodFilter,
} from '@/entities/entry/filter';
import type { Tag } from '@/entities/tag/schema';
import { MOODS, moodLabel } from '@/features/mood/moods';
import { getLocale, t } from '@/i18n';

/**
 * Фильтры списка (TFD-1.31).
 *
 * Чипы намеренно нейтральные (цвет живёт в точке), а не цветные пилюли, как у
 * `MoodPicker`: «Хорошо» здесь фильтрует список, а не создаёт запись, и эти два
 * действия не должны выглядеть одинаково.
 */

const PERIODS: readonly PeriodFilter[] = ['all', 'month', 'year'];

export interface ListFiltersProps {
  readonly filter: EntryFilter;
  readonly onChange: (filter: EntryFilter) => void;
  /** Сколько строк попало в окно отрисовки. */
  readonly shown: number;
  /** Сколько записей прошло фильтр. */
  readonly total: number;
  /** Словарь тегов для чипов фильтра; пустой — секция не показывается. */
  readonly tags?: readonly Tag[];
}

export function ListFilters({
  filter,
  onChange,
  shown,
  total,
  tags = [],
}: ListFiltersProps): ReactElement {
  // Свёрнут по умолчанию (TFD-2.16): фильтр не отнимает высоту у ленты, пока
  // пользователь сам его не раскроет. Состояние живёт только в сессии.
  const [open, setOpen] = useState(false);
  const active = isFilterActive(filter);
  const selectedTags = filter.tags ?? [];
  const locale = getLocale();
  const sortedTags = [...tags].sort((left, right) =>
    left.display.localeCompare(right.display, locale),
  );
  const moodFilters: readonly { readonly value: MoodFilter; readonly label: string }[] = [
    ...MOODS.map((mood) => ({ value: mood, label: moodLabel(mood) })),
    { value: 'none', label: t('mood.none') },
  ];

  const toggleMood = (value: MoodFilter): void => {
    const already = filter.moods.includes(value);
    const moods = already
      ? filter.moods.filter((mood) => mood !== value)
      : [...filter.moods, value];
    onChange({ ...filter, moods });
  };

  const toggleTag = (key: string): void => {
    const already = selectedTags.includes(key);
    const next = already ? selectedTags.filter((item) => item !== key) : [...selectedTags, key];
    onChange({ ...filter, tags: next });
  };

  const countLabel =
    shown < total ? t('filters.shownOfTotal', { shown, total }) : t('filters.count', { total });

  return (
    <section
      className={`filters${open ? '' : ' filters--collapsed'}`}
      aria-label={t('filters.title')}
    >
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
          <span className="filters__toggle-label">{t('filters.title')}</span>
          <span className="filters__chevron" aria-hidden="true">
            {open ? '▴' : '▾'}
          </span>
        </button>
        {active ? <span className="filters__flag">{t('filters.flag')}</span> : null}
        <p className="filters__count">{countLabel}</p>
      </div>

      <div className="filters__body" id="filters-body">
        <div className="filters__row" role="group" aria-label={t('filters.moodGroup')}>
          {moodFilters.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              className={`chip chip--${value}`}
              aria-label={t('filters.moodChipAria', { label })}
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

        {sortedTags.length > 0 ? (
          <div className="filters__row" role="group" aria-label={t('filters.tagsGroup')}>
            {sortedTags.map((tag) => (
              <button
                key={tag.key}
                type="button"
                className="chip chip--tag"
                aria-label={t('filters.tagAria', { tag: tag.display })}
                aria-pressed={selectedTags.includes(tag.key)}
                onClick={() => {
                  toggleTag(tag.key);
                }}
              >
                {tag.display}
              </button>
            ))}
          </div>
        ) : null}

        <div className="filters__row">
          <select
            className="filters__period"
            aria-label={t('filters.period')}
            value={filter.period}
            onChange={(event) => {
              onChange({ ...filter, period: event.target.value as PeriodFilter });
            }}
          >
            {PERIODS.map((period) => (
              <option key={period} value={period}>
                {periodLabel(period)}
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
              {t('filters.reset')}
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
