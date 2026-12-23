import type { ReactElement } from 'react';
import type { AnalyticsConsent } from '@/features/analytics/consent';
import { t } from '@/i18n';

/**
 * Блок «Статистика посещений» в табе «Настройки» (ADR-007). Показывает
 * текущее решение и позволяет переключить его; отзыв согласия чистит следы
 * Метрики (`revokeMetrika`).
 */
export interface AnalyticsPanelProps {
  readonly consent: AnalyticsConsent | undefined;
  readonly onEnable: () => void;
  readonly onDisable: () => void;
}

export function AnalyticsPanel({
  consent,
  onEnable,
  onDisable,
}: AnalyticsPanelProps): ReactElement {
  const on = consent === 'granted';
  return (
    <section className="ml-panel" aria-label={t('analytics.title')}>
      <p className="ml-panel__title">{t('analytics.title')}</p>
      {on ? (
        <>
          <p className="ml-panel__text">{t('analytics.on.text')}</p>
          <div className="ml-panel__actions">
            <button type="button" className="link" onClick={onDisable}>
              {t('analytics.disable')}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="ml-panel__text">{t('analytics.off.text')}</p>
          <div className="ml-panel__actions">
            <button type="button" className="link" onClick={onEnable}>
              {t('analytics.enable')}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
