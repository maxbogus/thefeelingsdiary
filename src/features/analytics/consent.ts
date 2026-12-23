import type { IDBPDatabase } from 'idb';
import { z } from 'zod';
import { META_KEYS, getMeta, setMeta, type TfdDatabase } from '@/storage/db';

/**
 * Согласие на статистику посещений (ADR-007).
 *
 * `granted` — можно подключать Яндекс.Метрику; `denied` — пользователь
 * отказался (никаких сторонних запросов). Отсутствие значения (`undefined`) —
 * ещё не спрашивали. Хранится в `meta.analyticsConsent`, переживает перезапуск.
 * Согласие — опт-ин: по умолчанию аналитика полностью выключена.
 */
export const AnalyticsConsentSchema = z.enum(['granted', 'denied']);
export type AnalyticsConsent = z.infer<typeof AnalyticsConsentSchema>;

/** Guard для границы чтения из IndexedDB. */
export function isAnalyticsConsent(value: unknown): value is AnalyticsConsent {
  return AnalyticsConsentSchema.safeParse(value).success;
}

/** Читает согласие; отсутствие/мусор → `undefined` (ещё не спрашивали). */
export async function loadAnalyticsConsent(
  db: IDBPDatabase<TfdDatabase>,
): Promise<AnalyticsConsent | undefined> {
  const stored = await getMeta<unknown>(db, META_KEYS.analyticsConsent);
  const parsed = AnalyticsConsentSchema.safeParse(stored);
  return parsed.success ? parsed.data : undefined;
}

/** Сохраняет решение пользователя. */
export async function saveAnalyticsConsent(
  db: IDBPDatabase<TfdDatabase>,
  consent: AnalyticsConsent,
): Promise<void> {
  await setMeta(db, META_KEYS.analyticsConsent, AnalyticsConsentSchema.parse(consent));
}

/** Префикс first-party куки, которые ставит тег Метрики. */
const METRIKA_COOKIE_PREFIX = '_ym_';
/** Ключи localStorage, которые использует Метрика (`_ym_uid`, `ym:…`). */
const METRIKA_STORAGE_PATTERN = /^(_ym|ym:)/;
/** Атрибут скрипта, по которому находим инжектированный тег Метрики. */
export const METRIKA_SCRIPT_ATTR = 'data-tfd-metrika';

/**
 * Удаляет все следы Метрики: инжектированный скрипт, её first-party куки и
 * записи localStorage. Идемпотентно и безопасно, если Метрика не грузилась.
 *
 * Отзыв согласия останавливает будущие отправки и чистит локальные следы;
 * уже отправленная в Метрику обезличенная статистика остаётся на стороне
 * Яндекса (удаляется только в кабинете Метрики) — см. ADR-007.
 */
export function revokeMetrika(): void {
  if (typeof document === 'undefined') return;

  for (const element of document.querySelectorAll(`script[${METRIKA_SCRIPT_ATTR}]`)) {
    element.remove();
  }

  const cookie = document.cookie;
  if (cookie !== '') {
    const names = cookie
      .split(';')
      .map((part) => part.split('=')[0]?.trim() ?? '')
      .filter((name) => name.startsWith(METRIKA_COOKIE_PREFIX));
    const expire = 'Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    const currentPath = typeof location === 'undefined' ? '/' : location.pathname;
    for (const name of names) {
      document.cookie = `${name}=; ${expire}; path=/`;
      if (currentPath !== '' && currentPath !== '/') {
        document.cookie = `${name}=; ${expire}; path=${currentPath}`;
      }
    }
  }

  if (typeof localStorage !== 'undefined') {
    const doomed: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key !== null && METRIKA_STORAGE_PATTERN.test(key)) doomed.push(key);
    }
    for (const key of doomed) localStorage.removeItem(key);
  }
}

/**
 * Применяет согласие: `granted` + заданный счётчик → лениво поднимает Метрику;
 * иначе — чистит возможные следы (в т.ч. оставшиеся с прошлой сессии куки).
 * Конкретный лоадер (со строками `mc.yandex.ru`) лежит в `metrika.ts` — он
 * грузится динамически, поэтому в основной бандл аналитика не попадает.
 */
export async function applyAnalyticsConsent(
  consent: AnalyticsConsent | undefined,
  counterId: string | undefined,
): Promise<void> {
  const id = counterId?.trim() ?? '';
  if (consent === 'granted' && id !== '') {
    const { loadMetrika } = await import('./metrika');
    loadMetrika(id);
    return;
  }
  revokeMetrika();
}
