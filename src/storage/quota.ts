/**
 * Место в браузере и честное поведение при переполнении (TFD-1.3, US-7).
 *
 * Требование: при `QuotaExceededError` пользователь получает сообщение, а не
 * молчаливую потерю записи. Поэтому все операции записи проходят через
 * `withQuotaGuard`, который превращает техническую ошибку в доменную.
 */

import { t } from '@/i18n';
import { ru } from '@/i18n/messages';
import { getLocale } from '@/i18n/locale';

export const QUOTA_MESSAGE = ru['quota.error'];

export interface QuotaEstimate {
  /** Занято байт, если браузер сообщает. */
  usage: number | null;
  /** Лимит байт для origin, если браузер сообщает. */
  quota: number | null;
  /** Заполнение в процентах 0–100, если известны обе величины. */
  percent: number | null;
}

const EMPTY_ESTIMATE: QuotaEstimate = { usage: null, quota: null, percent: null };

/** Ошибка квоты в терминах приложения. */
export class StorageQuotaError extends Error {
  constructor(readonly estimate: QuotaEstimate) {
    super(t('quota.error'));
    this.name = 'StorageQuotaError';
  }
}

/** `navigator.storage` есть не везде (и может отсутствовать в jsdom). */
function getStorage(): Partial<StorageManager> | undefined {
  return (globalThis.navigator as { storage?: StorageManager } | undefined)?.storage;
}

/**
 * `QuotaExceededError` приходит по-разному: именем в DOMException или
 * устаревшим кодом 22/1014 (Firefox). Обе формы считаем переполнением.
 */
export function isQuotaExceededError(error: unknown): boolean {
  if (error instanceof DOMException) {
    if (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
      return true;
    }
    // `code` помечен deprecated, но старые движки отдают только его.
    const legacyCode = (error as { code?: number }).code;
    return legacyCode === 22 || legacyCode === 1014;
  }

  if (typeof error === 'object' && error !== null && 'name' in error) {
    const name = (error as { name?: unknown }).name;
    return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
  }

  return false;
}

/** Оценка занятого места. В окружениях без Storage API возвращает пустые поля. */
export async function describeStorage(): Promise<QuotaEstimate> {
  const storage = getStorage();
  if (typeof storage?.estimate !== 'function') return EMPTY_ESTIMATE;

  try {
    const estimate = await storage.estimate();
    const usage = typeof estimate.usage === 'number' ? estimate.usage : null;
    const quota = typeof estimate.quota === 'number' ? estimate.quota : null;
    const percent = usage !== null && quota !== null && quota > 0 ? (usage / quota) * 100 : null;
    return { usage, quota, percent };
  } catch {
    return EMPTY_ESTIMATE;
  }
}

/**
 * Просит браузер не вычищать данные при нехватке места (US-7).
 * Возвращает `false`, если API нет или браузер отказал.
 */
export async function requestPersistence(): Promise<boolean> {
  const storage = getStorage();
  if (typeof storage?.persist !== 'function') return false;

  try {
    if (typeof storage.persisted === 'function' && (await storage.persisted())) return true;
    return await storage.persist();
  } catch {
    return false;
  }
}

/**
 * Оборачивает запись: переполнение квоты становится `StorageQuotaError`
 * с актуальной оценкой места, остальные ошибки пробрасываются как есть.
 */
export async function withQuotaGuard<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (!isQuotaExceededError(error)) throw error;
    throw new StorageQuotaError(await describeStorage());
  }
}

/** Человекочитаемый размер: 1.4 МБ, 820 КБ, 512 Б. */
export function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return '—';
  const locale = getLocale();
  const baseUnit = locale === 'en' ? 'B' : 'Б';
  if (bytes < 1024) return `${String(bytes)} ${baseUnit}`;

  const units =
    locale === 'en' ? (['KB', 'MB', 'GB', 'TB'] as const) : (['КБ', 'МБ', 'ГБ', 'ТБ'] as const);
  let value = bytes / 1024;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  const digits = value >= 10 ? 0 : 1;
  return `${value.toFixed(digits)} ${units[unitIndex] ?? baseUnit}`;
}
