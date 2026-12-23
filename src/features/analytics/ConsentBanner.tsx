import type { ReactElement } from 'react';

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
    <section className="banner consent" role="region" aria-label="Согласие на статистику">
      <p className="consent__text">
        Помочь считать посещения? Подключим обезличенную статистику (Яндекс.Метрика) — только с
        вашего согласия. Записи дневника и анализ никуда не отправляются.
      </p>
      <div className="consent__actions">
        <button type="button" className="button" onClick={onAccept}>
          Разрешить
        </button>
        <button type="button" className="link" onClick={onDecline}>
          Спасибо, без статистики
        </button>
      </div>
    </section>
  );
}
