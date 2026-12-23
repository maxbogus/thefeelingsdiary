import type { IDBPDatabase } from 'idb';
import { z } from 'zod';
import { getMeta, META_KEYS, setMeta, type TfdDatabase } from '@/storage/db';

/**
 * Локаль интерфейса (TFD-1.17: RU по умолчанию + ручной переключатель).
 *
 * Русский — дефолт: он совпадает с исходным сайтом и палитрой-контрактом, а
 * все тексты по умолчанию остаются прежними. Выбор пользователя хранится в
 * `meta.locale`; применяется к документу через `<html lang>` (скринридеры,
 * поиск). Смена локали уведомляет подписчиков — `useLocale()` перерисовывает
 * дерево, а `t()` в момент рендера читает актуальное значение через `getLocale`.
 */
export const LocaleSchema = z.enum(['ru', 'en']);
export type Locale = z.infer<typeof LocaleSchema>;

/** Русский — локаль по умолчанию. */
export const DEFAULT_LOCALE: Locale = 'ru';

/** Guard для границы чтения из IndexedDB. */
export function isLocale(value: unknown): value is Locale {
  return LocaleSchema.safeParse(value).success;
}

/** Читает локаль; отсутствие/порча → русская. */
export async function loadLocale(db: IDBPDatabase<TfdDatabase>): Promise<Locale> {
  const stored = await getMeta<unknown>(db, META_KEYS.locale);
  return isLocale(stored) ? stored : DEFAULT_LOCALE;
}

/** Валидирует и сохраняет локаль. */
export async function saveLocale(db: IDBPDatabase<TfdDatabase>, locale: Locale): Promise<void> {
  await setMeta(db, META_KEYS.locale, LocaleSchema.parse(locale));
}

let currentLocale: Locale = DEFAULT_LOCALE;
const listeners = new Set<() => void>();

/** Текущая локаль (по умолчанию — русская). */
export function getLocale(): Locale {
  return currentLocale;
}

/** Применяет язык к документу (`<html lang>`). Безопасно в jsdom/SSR. */
export function applyLocale(locale: Locale): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = locale;
}

/** Переключает локаль, применяет её к документу и уведомляет подписчиков. */
export function setLocale(locale: Locale): void {
  if (locale === currentLocale) {
    applyLocale(locale);
    return;
  }
  currentLocale = locale;
  applyLocale(locale);
  for (const listener of listeners) listener();
}

/** Подписка на смену локали (источник для `useSyncExternalStore`). */
export function subscribeLocale(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
