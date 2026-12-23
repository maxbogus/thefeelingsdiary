import type { ReactElement } from 'react';
import { t } from '@/i18n';

/**
 * Баннер согласия на статистику (ADR-007). Показывается один раз, пока
 * пользователь не выбрал «Разрешить» или «Без статистики». Сам ничего не
 * грузит — сообщает намерение наверх (`onAccept`/`onDecline`).
 */
export interface ConsentBannerProps {
  readonly onAccept: () => void;
  readonly onDecline: () => void;
}

export function ConsentBanner({ onAccept, onDecline }: ConsentBannerProps): ReactElement {
  return (
    <section className="banner consent" role="region" aria-label={t('consent.analytics.aria')}>
      <p className="consent__text">{t('consent.analytics.text')}</p>
      <div className="consent__actions">
        <button type="button" className="button" onClick={onAccept}>
          {t('consent.analytics.accept')}
        </button>
        <button type="button" className="link" onClick={onDecline}>
          {t('consent.analytics.decline')}
        </button>
      </div>
    </section>
  );
}
