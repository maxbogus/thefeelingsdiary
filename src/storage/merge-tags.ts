import type { IDBPDatabase } from 'idb';
import { addAlias, resolveTagKey } from '@/entities/tag/aliases';
import { mergeTagKeys } from '@/entities/tag/merge';
import { appendTagMerge, loadTagAliases, saveTagAliases } from '@/storage/tag-aliases';
import type { TfdDatabase } from '@/storage/db';
import type { EntriesRepo } from '@/storage/entries-repo';
import type { TagsRepo } from '@/storage/tags-repo';

export interface MergeResult {
  readonly from: string;
  readonly to: string;
  /** Сколько записей перепривязано на целевой тег. */
  readonly entriesUpdated: number;
  readonly at: string;
}

/**
 * Ручной мерж тегов (Фаза 5, ADR-008) — только по явному действию пользователя.
 *
 * «Объединить Маша → Мария»:
 *  1. во всех записях ключ `fromKey` заменяется на `toKey` (дубли схлопываются);
 *  2. исходный тег удаляется из словаря;
 *  3. старый ключ запоминается как алиас `fromKey → toKey` (чтобы ручной ввод и
 *     `#Маша` резолвились в канон, а не создавали дубль);
 *  4. в журнал `meta.tagMerges` дописывается запись.
 */
export async function mergeTags(
  db: IDBPDatabase<TfdDatabase>,
  repo: EntriesRepo,
  tagsRepo: TagsRepo,
  fromKey: string,
  toKey: string,
): Promise<MergeResult> {
  if (fromKey === toKey) {
    throw new Error('Нельзя объединить тег сам с собой');
  }
  const source = await tagsRepo.get(fromKey);
  const target = await tagsRepo.get(toKey);
  if (source === undefined || target === undefined) {
    throw new Error('Оба тега должны существовать в словаре');
  }

  let entriesUpdated = 0;
  for (const entry of await repo.listAll()) {
    const keys = entry.tags;
    if (!keys?.includes(fromKey)) continue;
    await repo.update(entry.id, { tags: mergeTagKeys(keys, fromKey, toKey) });
    entriesUpdated += 1;
  }

  await tagsRepo.remove(fromKey);

  const aliases = await loadTagAliases(db);
  const terminal = resolveTagKey(toKey, aliases);
  await saveTagAliases(db, addAlias(aliases, fromKey, terminal));

  const at = new Date().toISOString();
  await appendTagMerge(db, { from: fromKey, to: toKey, at });

  return { from: fromKey, to: toKey, entriesUpdated, at };
}
