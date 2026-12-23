import { normalizeTag } from '@/entities/tag/normalize';
import type { Tag, TagKind } from '@/entities/tag/schema';

/**
 * Legacy-поля записи (до редизайна тегов, ADR-008): плоские списки строк
 * «люди / ситуации / цели». В новой модели это ключи тегов + `kind`.
 */
const LEGACY_FIELDS: readonly { readonly field: string; readonly kind: TagKind }[] = [
  { field: 'people', kind: 'person' },
  { field: 'situations', kind: 'situation' },
  { field: 'goals', kind: 'goal' },
];

export interface LegacyTagConversion {
  /** Ключи тегов записи: из legacy-полей + уже имеющихся `tags`. */
  readonly keys: string[];
  /** Теги словаря, выведенные из legacy-полей (дедуп по ключу). */
  readonly tags: Tag[];
}

/** Есть ли в сырой записи legacy-поля людей/ситуаций/целей. */
export function hasLegacyTagFields(raw: Record<string, unknown>): boolean {
  return LEGACY_FIELDS.some(({ field }) => field in raw);
}

/**
 * Конвертирует legacy-поля сырой записи в ключи тегов и словарь (ADR-008).
 *
 * Используется при импорте старых JSON-копий и совпадает с миграцией IDB
 * v1→v2: `people` → kind person, `situations` → situation, `goals` → goal;
 * ключ — `normalizeTag(value)`. Уже имеющиеся `tags` записи сохраняются.
 */
export function convertLegacyTags(
  raw: Record<string, unknown>,
  createdAt: number,
): LegacyTagConversion {
  const keys = new Set<string>();
  const tags = new Map<string, Tag>();

  const add = (value: unknown, kind: TagKind): void => {
    if (typeof value !== 'string') return;
    const key = normalizeTag(value);
    if (key === '') return;
    if (!tags.has(key)) {
      tags.set(key, { key, display: value.trim(), group: null, kind, createdAt });
    }
    keys.add(key);
  };

  for (const { field, kind } of LEGACY_FIELDS) {
    const values = raw[field];
    if (!Array.isArray(values)) continue;
    for (const value of values) add(value, kind);
  }
  if (Array.isArray(raw.tags)) {
    for (const value of raw.tags) {
      if (typeof value === 'string' && value !== '') keys.add(value);
    }
  }

  return { keys: [...keys], tags: [...tags.values()] };
}
