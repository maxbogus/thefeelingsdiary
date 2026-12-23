import { METRIKA_SCRIPT_ATTR } from '@/features/analytics/consent';

/** URL тега Яндекс.Метрики (грузится только после согласия, ADR-007). */
const METRIKA_TAG_URL = 'https://mc.yandex.ru/metrika/tag.js';

interface YmInitOptions {
  clickmap: boolean;
  trackLinks: boolean;
  accurateTrackBounce: boolean;
  webvisor: boolean;
}
type YmFn = (counterId: string, action: 'init', options?: YmInitOptions) => void;

declare global {
  interface Window {
    ym?: YmFn;
  }
}

/**
 * Подключает Яндекс.Метрику (ADR-007): инжектит тег и инициализирует счётчик
 * без Webvisor. Вызывается ТОЛЬКО из `applyAnalyticsConsent` при `granted` —
 * до согласия этот модуль не исполняется и сторонних запросов нет.
 * Идемпотентно: повторный вызов не плодит тег.
 */
export function loadMetrika(counterId: string): void {
  if (typeof document === 'undefined') return;
  if (document.querySelector(`script[${METRIKA_SCRIPT_ATTR}]`) !== null) return;

  const id = counterId.trim();
  if (id === '') return;

  const script = document.createElement('script');
  script.async = true;
  script.src = METRIKA_TAG_URL;
  script.setAttribute(METRIKA_SCRIPT_ATTR, 'true');
  script.addEventListener('load', () => {
    window.ym?.(id, 'init', {
      clickmap: false,
      trackLinks: false,
      accurateTrackBounce: false,
      webvisor: false,
    });
  });
  document.head.appendChild(script);
}
