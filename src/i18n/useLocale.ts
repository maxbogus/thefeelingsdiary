import { useSyncExternalStore } from 'react';
import { DEFAULT_LOCALE, getLocale, subscribeLocale, type Locale } from '@/i18n/locale';

/**
 * Реактивная локаль для React: подписывается на смену языка и перерисовывает
 * компонент. Серверный снимок — русская локаль по умолчанию.
 */
export function useLocale(): Locale {
  return useSyncExternalStore(subscribeLocale, getLocale, () => DEFAULT_LOCALE);
}
