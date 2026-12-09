import { z } from 'zod';
import { EntrySchema, type Entry } from '@/entities/entry/schema';
import type { EntriesRepo } from '@/storage/entries-repo';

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
});

/** Результат разбора файла: конверт валиден или список ошибок. */
export type ParsedImport =
  | { readonly ok: true; readonly entries: readonly unknown[] }
  | { readonly ok: false; readonly errors: readonly string[] };

/** Разбирает текст файла и проверяет конверт. Записи здесь НЕ валидируются. */
export function parseDiaryImport(text: string): ParsedImport {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['Файл не является корректным JSON.'] };
  }

  const parsed = DiaryEnvelopeSchema.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map(
        (issue) =>
          `${issue.path.join('.') === '' ? 'файл' : issue.path.join('.')}: ${issue.message}`,
      ),
    };
  }
  return { ok: true, entries: parsed.data.entries };
}

export interface ImportReport {
  readonly total: number;
  readonly imported: number;
  /** Дубли по id — уже есть в дневнике или повторяются внутри файла. */
  readonly skipped: number;
  /** Записи, не прошедшие схему. */
  readonly invalid: number;
  readonly errors: readonly string[];
}

/** Минимум репозитория для импорта: пакетная запись. */
export type ImportTarget = Pick<EntriesRepo, 'putMany'>;

/**
 * Импортирует записи. Валидные и не-дубли пишутся разом; остальные попадают
 * в отчёт. Хранилище не трогается, если писать нечего (чужой/битый файл).
 */
export async function importDiary(
  repo: ImportTarget,
  rawEntries: readonly unknown[],
  existingIds: ReadonlySet<string>,
): Promise<ImportReport> {
  const errors: string[] = [];
  const seen = new Set<string>();
  const toWrite: Entry[] = [];
  let skipped = 0;
  let invalid = 0;

  for (const raw of rawEntries) {
    const parsed = EntrySchema.safeParse(raw);
    if (!parsed.success) {
      invalid += 1;
      errors.push(
        `${describeEntry(raw)}: ${parsed.error.issues[0]?.message ?? 'не соответствует схеме'}`,
      );
      continue;
    }

    const entry = parsed.data;
    if (existingIds.has(entry.id) || seen.has(entry.id)) {
      skipped += 1;
      errors.push(`пропущен дубль id ${entry.id}`);
      continue;
    }

    seen.add(entry.id);
    toWrite.push(entry);
  }

  if (toWrite.length > 0) await repo.putMany(toWrite);

  return { total: rawEntries.length, imported: toWrite.length, skipped, invalid, errors };
}

function describeEntry(raw: unknown): string {
  if (typeof raw === 'object' && raw !== null && 'id' in raw) {
    const id: unknown = raw.id;
    if (typeof id === 'string' && id !== '') return `запись ${id}`;
  }
  return 'запись';
}
