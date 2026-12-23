/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

/**
 * Публичные переменные сборки (ADR-007). Не секреты: инлайнятся в бандл.
 * `VITE_YM_COUNTER_ID` — номер счётчика Яндекс.Метрики (пусто → аналитика выкл.).
 * `VITE_GSC_VERIFICATION` — значение `meta google-site-verification`.
 */
interface ImportMetaEnv {
  readonly VITE_YM_COUNTER_ID?: string;
  readonly VITE_GSC_VERIFICATION?: string;
}
