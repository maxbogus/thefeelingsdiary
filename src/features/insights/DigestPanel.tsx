import { useMemo, type ReactElement } from 'react';
import type { Entry } from '@/entities/entry/schema';
import { buildDigest, type DigestTrend } from '@/features/insights/digest';
import { moodLabel } from '@/features/mood/moods';
import { t } from '@/i18n';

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

const TREND_KEYS: Record<
  DigestTrend['direction'],
  'digest.trend.up' | 'digest.trend.down' | 'digest.trend.flat'
> = {
  up: 'digest.trend.up',
  down: 'digest.trend.down',
  flat: 'digest.trend.flat',
};

export function DigestPanel({ entries, now }: DigestPanelProps): ReactElement {
  const digest = useMemo(
    () => buildDigest(entries, now === undefined ? {} : { now }),
    [entries, now],
  );
  const moodRows = [
    { key: 'good' as const, label: moodLabel('good') },
    { key: 'normal' as const, label: moodLabel('normal') },
    { key: 'terrible' as const, label: moodLabel('terrible') },
    { key: 'unset' as const, label: t('mood.none') },
  ];

  return (
    <details className="ml-panel digest" aria-label={t('digest.aria')}>
      <summary className="ml-panel__title">{t('digest.summaryTitle')}</summary>
      {digest.empty ? (
        <p className="ml-panel__text">{t('digest.empty')}</p>
      ) : (
        <>
          <p className="ml-panel__text">
            {t('digest.weekLine', {
              total: digest.week.total,
              streak: digest.streakDays,
            })}
          </p>
          <table className="digest__table">
            <tbody>
              {moodRows.map((row) => (
                <tr key={row.key}>
                  <th scope="row">{row.label}</th>
                  <td>{digest.week.moodCounts[row.key]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="ml-panel__text">
            {t('digest.avgLine', {
              avg: Math.round(digest.week.avgLength),
              trend: t(TREND_KEYS[digest.trend.direction]),
            })}
          </p>
          {digest.themes.length > 0 ? (
            <p className="ml-panel__text">
              {t('digest.themes', {
                themes: digest.themes
                  .map((theme) => `${theme.ngram} (${String(theme.count)})`)
                  .join(', '),
              })}
            </p>
          ) : null}
        </>
      )}
    </details>
  );
}
