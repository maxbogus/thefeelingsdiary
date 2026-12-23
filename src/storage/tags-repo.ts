import type { IDBPDatabase } from 'idb';
import { TagSchema, type Tag } from '@/entities/tag/schema';
import type { TfdDatabase } from '@/storage/db';

/**
 * Репозиторий словаря тегов (ADR-008).
 *
 * Словарь `tags` (keyPath `key` = normalizeTag(display)) хранит канонический
 * display/kind/group. Связь с записями — массив ключей `Entry.tags`, поэтому
 * отдельной join-таблицы нет (ADR-002: всё в памяти). На границе записи тег
 * валидируется `TagSchema`.
 */
export interface TagsRepo {
  listAll(): Promise<Tag[]>;
  get(key: string): Promise<Tag | undefined>;
  put(tag: Tag): Promise<Tag>;
  /** Возвращает существующий тег или создаёт новый; существующий не перезаписывает. */
  ensure(tag: Tag): Promise<Tag>;
  remove(key: string): Promise<void>;
}

export function createTagsRepo(db: IDBPDatabase<TfdDatabase>): TagsRepo {
  function assertValid(tag: Tag): void {
    const parsed = TagSchema.safeParse(tag);
    if (!parsed.success) {
      throw new Error(`Тег ${tag.key} не соответствует схеме`);
    }
  }

  return {
    async listAll() {
      return db.getAll('tags');
    },

    async get(key) {
      return db.get('tags', key);
    },

    async put(tag) {
      assertValid(tag);
      await db.put('tags', tag);
      return tag;
    },

    async ensure(tag) {
      const existing = await db.get('tags', tag.key);
      if (existing !== undefined) return existing;
      assertValid(tag);
      await db.put('tags', tag);
      return tag;
    },

    async remove(key) {
      await db.delete('tags', key);
    },
  };
}

/** Индекс словаря по ключу для O(1)-матчинга (`Map.get`). */
export function indexTags(tags: readonly Tag[]): ReadonlyMap<string, Tag> {
  return new Map(tags.map((tag) => [tag.key, tag]));
}
