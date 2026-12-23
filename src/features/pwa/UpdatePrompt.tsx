import type { ReactElement } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { t } from '@/i18n';

/**
 * Экран обновления PWA (TFD-1.10).
 *
 * `registerType: 'prompt'` не перезагружает вкладку сам: когда новый service
 * worker готов, показываем «Доступно обновление — Обновить». Регистрация SW
 * живёт здесь (`useRegisterSW`), поэтому `injectRegister: false` и CSP без
 * inline-скриптов сохраняются.
 */
export function UpdatePrompt(): ReactElement | null {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!needRefresh) return null;

  return (
    <div className="toast" role="status">
      <span className="toast__text">{t('pwa.updateAvailable')}</span>
      <button
        type="button"
        className="toast__action"
        onClick={() => {
          void updateServiceWorker(true);
        }}
      >
        {t('pwa.update')}
      </button>
    </div>
  );
}
