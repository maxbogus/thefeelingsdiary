import type { ReactElement } from 'react';
import type { AnalyticsConsent } from '@/features/analytics/consent';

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
    <section className="ml-panel" aria-label="Статистика посещений">
      <p className="ml-panel__title">Статистика посещений</p>
      {on ? (
        <>
          <p className="ml-panel__text">
            Включена. Отправляется обезличенная статистика посещений (Яндекс.Метрика). Записи
            дневника не отправляются.
          </p>
          <div className="ml-panel__actions">
            <button type="button" className="link" onClick={onDisable}>
              Отключить
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="ml-panel__text">
            Выключена. Никаких запросов к сторонним сервисам не делается.
          </p>
          <div className="ml-panel__actions">
            <button type="button" className="link" onClick={onEnable}>
              Включить статистику
            </button>
          </div>
        </>
      )}
    </section>
  );
}
