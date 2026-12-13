import { useMemo, type ReactElement } from 'react';
import type { Entry, Mood } from '@/entities/entry/schema';
import { MOOD_LABELS } from '@/features/mood/moods';
import { monthlyMood, yearlyMood, type PeriodMood } from '@/features/insights/aggregate';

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

export function InsightsPanel({ entries }: InsightsPanelProps): ReactElement {
  const years = useMemo(() => yearlyMood(entries), [entries]);
  const months = useMemo(() => monthlyMood(entries), [entries]);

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

      <h3 className="insights__heading">По годам</h3>
      <ul className="insights__list">
        {years.map((period) => (
          <PeriodRow key={period.key} period={period} />
        ))}
      </ul>

      <h3 className="insights__heading">По месяцам</h3>
      <ul className="insights__list">
        {months.map((period) => (
          <PeriodRow key={period.key} period={period} />
        ))}
      </ul>
    </section>
  );
}
