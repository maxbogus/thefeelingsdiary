import type { IDBPDatabase } from 'idb';
import { z } from 'zod';
import type { TagAliases } from '@/entities/tag/aliases';
import { META_KEYS, getMeta, setMeta, type TfdDatabase } from '@/storage/db';

/**
 * Хранилище алиасов слияния тегов и журнала мержей (Фаза 5, ADR-008).
 * Живут в `meta` (не в схеме записей): переживают перезапуск, схему БД не
 * трогают.
 */
const TagAliasesSchema = z.record(z.string(), z.string());

export const TagMergeLogSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  at: z.string().min(1),
});
export type TagMergeLog = z.infer<typeof TagMergeLogSchema>;

const TagMergeLogsSchema = z.array(TagMergeLogSchema);

export async function loadTagAliases(db: IDBPDatabase<TfdDatabase>): Promise<TagAliases> {
  const stored = await getMeta<unknown>(db, META_KEYS.tagAliases);
  const parsed = TagAliasesSchema.safeParse(stored);
  return parsed.success ? parsed.data : {};
}

export async function saveTagAliases(
  db: IDBPDatabase<TfdDatabase>,
  aliases: TagAliases,
): Promise<void> {
  await setMeta(db, META_KEYS.tagAliases, aliases);
}

export async function loadTagMerges(db: IDBPDatabase<TfdDatabase>): Promise<TagMergeLog[]> {
  const stored = await getMeta<unknown>(db, META_KEYS.tagMerges);
  const parsed = TagMergeLogsSchema.safeParse(stored);
  return parsed.success ? parsed.data : [];
}

/** Дописывает запись журнала мержей (append-only). */
export async function appendTagMerge(
  db: IDBPDatabase<TfdDatabase>,
  log: TagMergeLog,
): Promise<TagMergeLog[]> {
  const logs = await loadTagMerges(db);
  const next = [...logs, log];
  await setMeta(db, META_KEYS.tagMerges, next);
  return next;
}
