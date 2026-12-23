import { z } from 'zod';
import { EntrySchema, type Entry } from '@/entities/entry/schema';
import { convertLegacyTags, hasLegacyTagFields } from '@/entities/tag/legacy';
import { TagSchema, type Tag } from '@/entities/tag/schema';
import type { EntriesRepo } from '@/storage/entries-repo';
import type { TagsRepo } from '@/storage/tags-repo';
import { t } from '@/i18n';

/**
 * Импорт JSON-копии дневника (TFD-1.8).
 *
 * Контракт с экспортом (`export.ts`): `{ app, schemaVersion, exportedAt, entries }`.
 * Сначала проверяется «конверт»: чужой или битый файл не доходит до хранилища.
 * Затем каждая запись валидируется `EntrySchema`; невалидные и дубли по id
 * пропускаются с отчётом, валидные пишутся разом (`putMany`).
 */

/** «Конверт» дампа: структура валидируется, записи — по одной ниже. */
const DiaryEnvelopeSchema = z.object({
  app: z.literal('thefeelingsdiary'),
  schemaVersion: z.number().int(),
  exportedAt: z.string(),
  entries: z.array(z.unknown()),
  // Словарь тегов (ADR-008) — необязателен для старых копий.
  tags: z.array(z.unknown()).optional(),
});

/** Результат разбора файла: конверт валиден или список ошибок. */
export type ParsedImport =
  | {
      readonly ok: true;
      readonly entries: readonly unknown[];
      readonly tags: readonly unknown[];
    }
  | { readonly ok: false; readonly errors: readonly string[] };

/** Разбирает текст файла и проверяет конверт. Записи здесь НЕ валидируются. */
export function parseDiaryImport(text: string): ParsedImport {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, errors: [t('import.invalidJson')] };
  }

  const parsed = DiaryEnvelopeSchema.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map(
        (issue) =>
          `${issue.path.join('.') === '' ? t('import.file') : issue.path.join('.')}: ${issue.message}`,
      ),
    };
  }
  return { ok: true, entries: parsed.data.entries, tags: parsed.data.tags ?? [] };
}

export interface ImportReport {
  readonly total: number;
  readonly imported: number;
  /** Дубли по id — уже есть в дневнике или повторяются внутри файла. */
  readonly skipped: number;
  /** Записи, не прошедшие схему. */
  readonly invalid: number;
  readonly errors: readonly string[];
  /** Теги словаря, выведенные из legacy-полей `people/situations/goals`. */
  readonly tags: readonly Tag[];
}

/** Минимум репозитория для импорта: пакетная запись. */
export type ImportTarget = Pick<EntriesRepo, 'putMany'>;

/** Сырая запись — объект (не массив и не null), чтобы читать legacy-поля. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Импортирует записи. Валидные и не-дубли пишутся разом; остальные попадают
 * в отчёт. Хранилище не трогается, если писать нечего (чужой/битый файл).
 *
 * Старые JSON-копии хранили людей/ситуации/цели плоскими полями
 * `people/situations/goals` — конвертируем их в ключи `tags` и словарь до
 * валидации, иначе `EntrySchema` молча отбросил бы их (ADR-008).
 */
export async function importDiary(
  repo: ImportTarget,
  rawEntries: readonly unknown[],
  existingIds: ReadonlySet<string>,
): Promise<ImportReport> {
  const errors: string[] = [];
  const seen = new Set<string>();
  const toWrite: Entry[] = [];
  const derivedTags = new Map<string, Tag>();
  const now = Date.now();
  let skipped = 0;
  let invalid = 0;

  for (const raw of rawEntries) {
    let candidate: unknown = raw;
    if (isRecord(raw) && hasLegacyTagFields(raw)) {
      const { keys, tags } = convertLegacyTags(raw, now);
      for (const tag of tags) if (!derivedTags.has(tag.key)) derivedTags.set(tag.key, tag);
      const converted: Record<string, unknown> = { ...raw, tags: keys };
      delete converted.people;
      delete converted.situations;
      delete converted.goals;
      candidate = converted;
    }

    const parsed = EntrySchema.safeParse(candidate);
    if (!parsed.success) {
      invalid += 1;
      errors.push(
        `${describeEntry(raw)}: ${parsed.error.issues[0]?.message ?? t('import.schemaMismatch')}`,
      );
      continue;
    }

    const entry = parsed.data;
    if (existingIds.has(entry.id) || seen.has(entry.id)) {
      skipped += 1;
      errors.push(t('import.duplicate', { id: entry.id }));
      continue;
    }

    seen.add(entry.id);
    toWrite.push(entry);
  }

  if (toWrite.length > 0) await repo.putMany(toWrite);

  return {
    total: rawEntries.length,
    imported: toWrite.length,
    skipped,
    invalid,
    errors,
    tags: [...derivedTags.values()],
  };
}

/** Минимум репозитория тегов для импорта: `ensure` (не перезаписывает существующий). */
export type TagImportTarget = Pick<TagsRepo, 'ensure'>;

/**
 * Импортирует словарь тегов из JSON-копии (ADR-008): каждый тег проверяется
 * `TagSchema`, битые пропускаются. Существующий тег с тем же ключом не
 * перезаписывается (`ensure`). Возвращает число обработанных тегов.
 */
export async function importTags(
  target: TagImportTarget,
  rawTags: readonly unknown[],
): Promise<number> {
  let imported = 0;
  for (const raw of rawTags) {
    const parsed = TagSchema.safeParse(raw);
    if (!parsed.success) continue;
    await target.ensure(parsed.data);
    imported += 1;
  }
  return imported;
}

function describeEntry(raw: unknown): string {
  if (typeof raw === 'object' && raw !== null && 'id' in raw) {
    const id: unknown = raw.id;
    if (typeof id === 'string' && id !== '') return t('import.entryWithId', { id });
  }
  return t('import.entry');
}
