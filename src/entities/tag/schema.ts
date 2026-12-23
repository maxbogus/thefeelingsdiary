import { z } from 'zod';
import { normalizeTag } from '@/entities/tag/normalize';

/**
 * Модель тега (ADR-008).
 *
 * `key` — нормализованный (`normalizeTag`) и неизменный идентификатор тега,
 * уникальный в словаре; `display` — как показываем (редактируемо); `kind` —
 * необязательная метка «люди / ситуации / цели»; `group` — группа, в матчинге
 * не участвует. Связь запись ↔ тег — массив `Entry.tags` из ключей.
 *
 * Использование (`useCount`/`lastUsedAt`) в словаре не хранится, а выводится
 * из записей — так нет расхождения счётчиков (ADR-008).
 */
export const TagKindSchema = z.enum(['person', 'situation', 'goal']);
export type TagKind = z.infer<typeof TagKindSchema>;

export const TagSchema = z.object({
  key: z.string().min(1),
  display: z.string().min(1),
  group: z.string().nullable(),
  kind: TagKindSchema.nullable(),
  createdAt: z.number().int(),
});
export type Tag = z.infer<typeof TagSchema>;

/**
 * Сырой тег-кандидат из тела записи (Фаза 3, ADR-008): то, что извлекает
 * извлекатель (явный префикс `#`/`>` или совпадение словаря) до матчинга со
 * словарём. Кэшируется в `Entry.analysis.rawTags`; матчинг (`normalizeTag` +
 * `Map.get`) выполняется каждый раз заново, поэтому смена словаря не требует
 * переизвлечения.
 */
export const RawTagSchema = z.object({
  raw: z.string().min(1),
  start: z.number().int().min(0),
  end: z.number().int().min(0),
  kind: TagKindSchema.nullable(),
});
export type RawTag = z.infer<typeof RawTagSchema>;

/** Guard для границ (IndexedDB, импорт JSON): проверка без исключений. */
export function isTag(value: unknown): value is Tag {
  return TagSchema.safeParse(value).success;
}

/**
 * Префиксы kind при вводе: ASCII, набираются с клавиатуры (ADR-008).
 *   `#` → person (люди), `>` → goal (цели), без префикса → kind: null.
 * Префикс стрипается из display и сохраняется в kind.
 */
const KIND_PREFIXES: readonly { readonly prefix: string; readonly kind: TagKind }[] = [
  { prefix: '#', kind: 'person' },
  { prefix: '>', kind: 'goal' },
];

export interface ParsedTagInput {
  readonly kind: TagKind | null;
  readonly display: string;
}

/** Разбирает ввод тега: снимает префикс kind и отдаёт display. */
export function parseTagInput(raw: string): ParsedTagInput {
  const trimmed = raw.trim();
  for (const { prefix, kind } of KIND_PREFIXES) {
    if (trimmed.startsWith(prefix)) {
      return { kind, display: trimmed.slice(prefix.length).trim() };
    }
  }
  return { kind: null, display: trimmed };
}

/** Собирает Tag из ввода пользователя; `null`, если после снятия префикса пусто. */
export function tagFromInput(raw: string, createdAt: number): Tag | null {
  const { kind, display } = parseTagInput(raw);
  const key = normalizeTag(display);
  if (key === '') return null;
  return { key, display, group: null, kind, createdAt };
}
