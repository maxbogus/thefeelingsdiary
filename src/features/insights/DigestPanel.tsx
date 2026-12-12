import { useMemo, type ReactElement } from 'react';
import type { Entry } from '@/entities/entry/schema';
import { buildDigest, type DigestTrend } from '@/features/insights/digest';

/**
 * Панель «Дайджест» (TFD-2.8).
 *
 * Показывает числа недельного дайджеста на устройстве: распределение
 * настроений за 7 дней, серию дней подряд, среднюю длину, частые темы и
 * тренд T0. Сеть и LLM не задействованы — все числа считает `buildDigest`.
 * Свёрнута по умолчанию, чтобы не отвлекать от ленты.
 */
export interface DigestPanelProps {
  readonly entries: readonly Entry[];
  /** Опорная дата (для тестов); по умолчанию — текущий момент. */
  readonly now?: Date;
}

const MOOD_ROWS = [
  { key: 'good', label: 'Хорошо' },
  { key: 'normal', label: 'Нормально' },
  { key: 'terrible', label: 'Плохо' },
  { key: 'unset', label: 'Без настроения' },
] as const;

const TREND_LABELS: Record<DigestTrend['direction'], string> = {
  up: 'настроение растёт',
  down: 'настроение снижается',
  flat: 'настроение ровное',
};

export function DigestPanel({ entries, now }: DigestPanelProps): ReactElement {
  const digest = useMemo(
    () => buildDigest(entries, now === undefined ? {} : { now }),
    [entries, now],
  );

  return (
    <details className="ml-panel digest" aria-label="Дайджест">
      <summary className="ml-panel__title">Дайджест за неделю</summary>
      {digest.empty ? (
        <p className="ml-panel__text">За последние 30 дней записей нет.</p>
      ) : (
        <>
          <p className="ml-panel__text">
            Записано за 7 дней: {digest.week.total} · серия {digest.streakDays} дн. подряд
          </p>
          <table className="digest__table">
            <tbody>
              {MOOD_ROWS.map((row) => (
                <tr key={row.key}>
                  <th scope="row">{row.label}</th>
                  <td>{digest.week.moodCounts[row.key]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="ml-panel__text">
            Средняя длина: {Math.round(digest.week.avgLength)} симв. ·{' '}
            {TREND_LABELS[digest.trend.direction]}
          </p>
          {digest.themes.length > 0 ? (
            <p className="ml-panel__text">
              Частые темы:{' '}
              {digest.themes.map((theme) => `${theme.ngram} (${String(theme.count)})`).join(', ')}
            </p>
          ) : null}
        </>
      )}
    </details>
  );
}
