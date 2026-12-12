import { LegacyPayloadSchema, type LegacyEntry } from '@/features/migration/legacy.schema';

/**
 * Чтение старого дневника (SPEC §4, ADR-004).
 *
 * Два входа: `localStorage["entries"]` (родной origin) и текст из буфера/файла
 * (другой origin, `TFD-1.16`). Оба проходят один и тот же `safeParse`, поэтому
 * поведение одинаковое, а сырая строка всегда сохраняется целиком для бэкапа.
 */

export const LEGACY_STORAGE_KEY = 'entries';

/** Origin, на котором живут записи старого дневника. Только для диагностики. */
export const LEGACY_ORIGIN = 'https://thefeelingsdiary.ru';

/**
 * Страница бэкапа старой версии дневника (приложение-предшественник).
 * В прод-сборке — путь пользователю за старыми данными: там остался экспорт
 * исходного сайта (смена origin на новый сделала бы записи недоступными, ADR-004).
 */
export const LEGACY_BACKUP_URL = `${LEGACY_ORIGIN}/backup`;

export type LegacyReadStatus = 'empty' | 'ok' | 'invalid';

export interface LegacyReadResult {
  readonly status: LegacyReadStatus;
  /** Сырая строка как есть — уходит в `meta.legacyBackup` без изменений. */
  readonly raw: string | null;
  readonly entries: readonly LegacyEntry[];
  readonly issues: readonly string[];
}

const EMPTY: LegacyReadResult = { status: 'empty', raw: null, entries: [], issues: [] };

/** Разбирает строку из localStorage или из поля импорта. */
export function parseLegacyPayload(raw: string): LegacyReadResult {
  const trimmed = raw.trim();
  if (trimmed === '') return EMPTY;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { status: 'invalid', raw, entries: [], issues: [`JSON не разбирается: ${reason}`] };
  }

  const result = LegacyPayloadSchema.safeParse(parsed);
  if (!result.success) {
    return {
      status: 'invalid',
      raw,
      entries: [],
      issues: result.error.issues.map(
        (issue) => `${issue.path.join('.') || 'запись'}: ${issue.message}`,
      ),
    };
  }

  if (result.data.length === 0) return { ...EMPTY, raw };

  return { status: 'ok', raw, entries: result.data, issues: [] };
}

/** Читает `localStorage["entries"]`. Ничего не пишет и не удаляет. */
export function readLegacyFromStorage(storage?: Storage): LegacyReadResult {
  const store = storage ?? safeLocalStorage();
  if (store === undefined) {
    return { ...EMPTY, issues: ['localStorage недоступен в этом окружении'] };
  }

  let raw: string | null;
  try {
    raw = store.getItem(LEGACY_STORAGE_KEY);
  } catch {
    return { ...EMPTY, issues: ['localStorage заблокирован браузером'] };
  }

  if (raw === null) return EMPTY;
  return parseLegacyPayload(raw);
}

/**
 * Пользователь может открыть дневник на другом адресе (localhost, staging,
 * новый домен) — там старых записей нет, и об этом нужно сказать, а не
 * показывать пустой список.
 */
export function isForeignOrigin(origin?: string): boolean {
  const current = origin ?? currentOrigin();
  return current !== undefined && current !== LEGACY_ORIGIN;
}

function safeLocalStorage(): Storage | undefined {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage;
  } catch {
    return undefined;
  }
}

function currentOrigin(): string | undefined {
  return (globalThis as { location?: Location }).location?.origin;
}
