import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import type { Entry, Mood } from '@/entities/entry/schema';
import type { Tag } from '@/entities/tag/schema';
import { ghostAcceptance, tagCoverage, topTags, type GhostStats } from '@/entities/tag/usage';
import { MOOD_LABELS } from '@/features/mood/moods';
import {
  dailyMood,
  filterByPeriod,
  monthlyMood,
  moodByTag,
  moodCounts,
  weekdayMood,
  yearlyMood,
  type MoodCounts,
  type PeriodMood,
  type TagMood,
} from '@/features/insights/aggregate';

/**
 * Таб «Анализ» (TFD-2.13).
 *
 * Показывает доминирующее настроение по годам и месяцам, посчитанное из
 * вложенных записей на устройстве (`monthlyMood`/`yearlyMood`). Сеть и ML не
 * задействованы: итог — самое частое настроение периода, «без настроения» в
 * голосовании не участвует.
 */
export interface InsightsPanelProps {
  readonly entries: readonly Entry[];
  /** Словарь тегов (ADR-008) для display по ключу. */
  readonly tags?: readonly Tag[];
  /** Счётчики ghost-подсказок за сессию (Фаза 6, метрики). */
  readonly ghostStats?: GhostStats;
}

/** Русская форма «запись» для числа записей периода. */
function entriesLabel(total: number): string {
  const mod10 = total % 10;
  const mod100 = total % 100;
  if (mod10 === 1 && mod100 !== 11) return `${String(total)} запись`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${String(total)} записи`;
  return `${String(total)} записей`;
}

function MoodBadge({ mood }: { readonly mood: Mood | null }): ReactElement {
  if (mood === null) {
    return <span className="insights__mood insights__mood--none">Без настроения</span>;
  }
  return (
    <span className={`insights__mood insights__mood--${mood}`}>
      <span className="insights__dot" aria-hidden="true" />
      {MOOD_LABELS[mood]}
    </span>
  );
}

function PeriodRow({ period }: { readonly period: PeriodMood }): ReactElement {
  const { counts } = period;
  const breakdown = [
    `${MOOD_LABELS.good.toLowerCase()} ${String(counts.good)}`,
    `${MOOD_LABELS.normal.toLowerCase()} ${String(counts.normal)}`,
    `${MOOD_LABELS.terrible.toLowerCase()} ${String(counts.terrible)}`,
  ];
  if (counts.unset > 0) breakdown.push(`без настроения ${String(counts.unset)}`);

  return (
    <li className="insights__row">
      <div className="insights__row-main">
        <span className="insights__label">{period.label}</span>
        <MoodBadge mood={period.mood} />
        <span className="insights__count">{entriesLabel(period.total)}</span>
      </div>
      <p className="insights__breakdown">{breakdown.join(' · ')}</p>
    </li>
  );
}

type PeriodOption = 'month' | 'quarter' | 'half' | 'year' | 'all';

const PERIOD_OPTIONS: readonly { value: PeriodOption; label: string }[] = [
  { value: 'month', label: 'Месяц' },
  { value: 'quarter', label: '3 месяца' },
  { value: 'half', label: 'Полгода' },
  { value: 'year', label: 'Год' },
  { value: 'all', label: 'Всё время' },
];

/** Начало периода относительно `now`; `all` — с начала времён. */
function periodStart(option: PeriodOption, now: Date): Date {
  switch (option) {
    case 'month':
      return new Date(now.getFullYear(), now.getMonth(), 1);
    case 'quarter':
      return new Date(now.getFullYear(), now.getMonth() - 2, 1);
    case 'half':
      return new Date(now.getFullYear(), now.getMonth() - 5, 1);
    case 'year':
      return new Date(now.getFullYear(), 0, 1);
    case 'all':
      return new Date(0);
  }
}

/** Donut долей настроения за период (SVG, без библиотек). */
function MoodDonut({ counts }: { readonly counts: MoodCounts }): ReactElement {
  const segments = [
    { key: 'good', value: counts.good, color: 'var(--color-good)' },
    { key: 'normal', value: counts.normal, color: 'var(--color-normal)' },
    { key: 'terrible', value: counts.terrible, color: 'var(--color-terrible)' },
    { key: 'none', value: counts.unset, color: 'var(--color-text-faint)' },
  ];
  const total = segments.reduce((sum, item) => sum + item.value, 0);

  if (total === 0) {
    return <p className="ml-panel__text">Нет данных за выбранный период.</p>;
  }

  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="analytics">
      <svg
        viewBox="0 0 100 100"
        className="analytics__donut"
        role="img"
        aria-label="Доли настроения"
      >
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="var(--color-surface)"
          strokeWidth={16}
        />
        {segments
          .filter((item) => item.value > 0)
          .map((item) => {
            const length = (item.value / total) * circumference;
            const circle = (
              <circle
                key={item.key}
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke={item.color}
                strokeWidth={16}
                strokeDasharray={`${String(length)} ${String(circumference - length)}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 50 50)"
              />
            );
            offset += length;
            return circle;
          })}
      </svg>
      <ul className="analytics__legend">
        <li>
          <span className="analytics__swatch analytics__swatch--good" /> {MOOD_LABELS.good}{' '}
          {counts.good}
        </li>
        <li>
          <span className="analytics__swatch analytics__swatch--normal" /> {MOOD_LABELS.normal}{' '}
          {counts.normal}
        </li>
        <li>
          <span className="analytics__swatch analytics__swatch--terrible" /> {MOOD_LABELS.terrible}{' '}
          {counts.terrible}
        </li>
        {counts.unset > 0 ? (
          <li>
            <span className="analytics__swatch analytics__swatch--none" /> Без настроения{' '}
            {counts.unset}
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/** Столбики по дням недели: высота — число записей, цвет — доминирующее настроение. */
function WeekdayBars({ entries }: { readonly entries: readonly Entry[] }): ReactElement {
  const data = weekdayMood(entries);
  const max = Math.max(1, ...data.map((item) => item.total));

  return (
    <div className="weekday-bars" role="img" aria-label="Настроение по дням недели">
      {data.map((item) => (
        <div key={item.weekday} className="weekday-bars__col">
          <div
            className={`weekday-bars__bar weekday-bars__bar--${item.mood ?? 'none'}`}
            style={{ height: `${String((item.total / max) * 100)}%` }}
            title={`${item.label}: ${entriesLabel(item.total)}`}
          />
          <span className="weekday-bars__label">{item.label}</span>
        </div>
      ))}
    </div>
  );
}

const MONTH_SHORT = [
  'Янв',
  'Фев',
  'Мар',
  'Апр',
  'Май',
  'Июн',
  'Июл',
  'Авг',
  'Сен',
  'Окт',
  'Ноя',
  'Дек',
];
const pad2 = (value: number): string => String(value).padStart(2, '0');

/** Число дней в месяце с учётом високосного года (февраль 28/29). */
function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

/**
 * «Год в пикселях»: фиксированная сетка 12 × 31.
 *
 * У каждого месяца ровно 31 слот, поэтому строки выровнены. Дни за пределами
 * длины месяца — пустые плейсхолдеры (`--empty`). Реальных дней 365 (или 366 в
 * високосный год — февраль 29), остальное — добивка. Клетки растягиваются на
 * ширину панели (`aspect-ratio: 1`).
 */
function YearInPixels({
  entries,
  year,
}: {
  readonly entries: readonly Entry[];
  readonly year: number;
}): ReactElement {
  const byDay = new Map<string, Mood | null>();
  for (const day of dailyMood(entries)) byDay.set(day.key, day.mood);
  const leap = daysInMonth(year, 1) === 29;

  return (
    <div
      className="pixels"
      role="img"
      aria-label={`Год в пикселях, ${String(year)}${leap ? ' (високосный)' : ''}`}
    >
      {MONTH_SHORT.map((label, month) => {
        const days = daysInMonth(year, month);
        return (
          <div key={label} className="pixels__row">
            <span className="pixels__month">{label}</span>
            {Array.from({ length: 31 }, (_, index) => {
              if (index >= days) {
                return (
                  <span
                    key={`empty-${String(index)}`}
                    className="pixels__cell pixels__cell--empty"
                    aria-hidden="true"
                  />
                );
              }
              const key = `${String(year)}-${pad2(month + 1)}-${pad2(index + 1)}`;
              const mood = byDay.get(key);
              const modifier = mood === undefined ? '' : ` pixels__cell--${mood ?? 'none'}`;
              return <span key={key} className={`pixels__cell${modifier}`} title={key} />;
            })}
          </div>
        );
      })}
    </div>
  );
}

/** Список агрегатов по тегу (люди/ситуации/цели): тег → настроение + счётчики. */
function TagList({ items }: { readonly items: readonly TagMood[] }): ReactElement {
  return (
    <ul className="insights__list">
      {items.map((item) => (
        <li key={item.tag} className="insights__row">
          <div className="insights__row-main">
            <span className="insights__label">{item.tag}</span>
            <MoodBadge mood={item.mood} />
            <span className="insights__count">{entriesLabel(item.total)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Схлопывающийся блок «Анализа» на нативном `<details>`.
 *
 * `<h3>` внутри `<summary>` сохраняет роль heading (тесты и a11y), содержимое
 * идёт после summary. По умолчанию раскрыт; состояние живёт в DOM (session-only).
 */
function Section({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <details className="insights__section" open>
      <summary className="insights__section-summary">
        <h3 className="insights__heading">{title}</h3>
      </summary>
      {children}
    </details>
  );
}

export function InsightsPanel({
  entries,
  tags = [],
  ghostStats = { confirmed: 0, rejected: 0 },
}: InsightsPanelProps): ReactElement {
  const years = useMemo(() => yearlyMood(entries), [entries]);
  const months = useMemo(() => monthlyMood(entries), [entries]);
  const tagMoods = useMemo(() => {
    const byKey = moodByTag(entries, (entry) => entry.tags);
    const display = new Map(tags.map((tag) => [tag.key, tag.display]));
    return byKey.map((item) => ({ ...item, tag: display.get(item.tag) ?? item.tag }));
  }, [entries, tags]);
  // Топ тегов и метрики (Фаза 6).
  const tagsTop = useMemo(() => {
    const display = new Map(tags.map((tag) => [tag.key, tag.display]));
    return topTags(entries, 5).map((item) => ({
      ...item,
      display: display.get(item.key) ?? item.key,
    }));
  }, [entries, tags]);
  const coverage = useMemo(() => tagCoverage(entries), [entries]);
  const acceptance = ghostAcceptance(ghostStats.confirmed, ghostStats.rejected);
  const [period, setPeriod] = useState<PeriodOption>('year');
  const latestYear = useMemo(() => {
    let year = new Date().getFullYear();
    let latest = -Infinity;
    for (const entry of entries) {
      const when = new Date(entry.createdAt);
      const time = when.getTime();
      if (!Number.isNaN(time) && time > latest) {
        latest = time;
        year = when.getFullYear();
      }
    }
    return year;
  }, [entries]);
  const periodEntries = useMemo(() => {
    const now = new Date();
    return filterByPeriod(entries, periodStart(period, now), now);
  }, [entries, period]);
  const periodCounts = useMemo(() => moodCounts(periodEntries), [periodEntries]);

  if (entries.length === 0) {
    return (
      <section className="ml-panel insights" aria-label="Анализ настроения">
        <p className="ml-panel__title">Анализ настроения</p>
        <p className="ml-panel__text">
          Записей пока нет — как только появятся, здесь будет настроение месяцев и лет.
        </p>
      </section>
    );
  }

  return (
    <section className="ml-panel insights" aria-label="Анализ настроения">
      <p className="ml-panel__title">Анализ настроения</p>
      <p className="ml-panel__text">
        Настроение периода — самое частое среди записей. Всего записей: {entries.length}.
      </p>

      <Section title="Настроение за период">
        <label className="period-select">
          <span className="period-select__label">Период</span>
          <select
            value={period}
            onChange={(event) => {
              setPeriod(event.target.value as PeriodOption);
            }}
          >
            {PERIOD_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <MoodDonut counts={periodCounts} />
      </Section>

      <Section title="По дням недели">
        <WeekdayBars entries={entries} />
      </Section>

      <Section title="Год в пикселях">
        <YearInPixels entries={entries} year={latestYear} />
      </Section>

      <Section title="По годам">
        <ul className="insights__list">
          {years.map((periodItem) => (
            <PeriodRow key={periodItem.key} period={periodItem} />
          ))}
        </ul>
      </Section>

      <Section title="По месяцам">
        <ul className="insights__list">
          {months.map((periodItem) => (
            <PeriodRow key={periodItem.key} period={periodItem} />
          ))}
        </ul>
      </Section>

      {tagMoods.length > 0 ? (
        <Section title="По тегам">
          <TagList items={tagMoods} />
        </Section>
      ) : null}

      {tagsTop.length > 0 ? (
        <Section title="Топ тегов">
          <ul className="insights__list">
            {tagsTop.map((item) => (
              <li key={item.key} className="insights__row">
                <span>{item.display}</span>
                <span>{entriesLabel(item.useCount)}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="Метрики тегов">
        <ul className="insights__list">
          <li className="insights__row">
            <span>Записей с тегом</span>
            <span>{`${String(coverage.withTags)} из ${String(coverage.total)}`}</span>
          </li>
          <li className="insights__row">
            <span>Подтверждено подсказок</span>
            <span>
              {acceptance === null
                ? '—'
                : `${String(Math.round(acceptance * 100))}% (${String(ghostStats.confirmed)} из ${String(ghostStats.confirmed + ghostStats.rejected)})`}
            </span>
          </li>
        </ul>
      </Section>
    </section>
  );
}
