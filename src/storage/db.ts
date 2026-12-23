import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Entry, Mood } from '@/entities/entry/schema';
import { normalizeTag } from '@/entities/tag/normalize';
import type { Tag, TagKind } from '@/entities/tag/schema';

/**
 * Схема хранилища (SPEC §3, TFD-1.3).
 *
 * `entries` — записи с индексами `createdAt` (хронология) и `mood` (фильтры);
 * `meta` — служебные ключи: `schemaVersion`, `settings`, `mlState`,
 * `legacyBackup`, `lastMigration`.
 *
 * При 2 000 записей и поиске по подстроке выгоднее держать всё в памяти
 * (ADR-002), поэтому репозиторий отдаёт полный список; индексы нужны для
 * дешёвой записи/чтения и будущих фильтров.
 */

export const DB_NAME = 'tfd';
export const SCHEMA_VERSION = 2;

/** Служебные ключи в сторе `meta`. */
export const META_KEYS = {
  schemaVersion: 'schemaVersion',
  settings: 'settings',
  mlState: 'mlState',
  mlConsent: 'mlConsent',
  theme: 'theme',
  legacyBackup: 'legacyBackup',
  lastMigration: 'lastMigration',
  tagAliases: 'tagAliases',
  tagMerges: 'tagMerges',
} as const;

export type MetaKey = (typeof META_KEYS)[keyof typeof META_KEYS];

export interface MetaRecord {
  key: string;
  value: unknown;
}

export interface TfdDatabase extends DBSchema {
  entries: {
    key: string;
    value: Entry;
    indexes: { createdAt: string; mood: Mood };
  };
  meta: {
    key: string;
    value: MetaRecord;
  };
  tags: {
    key: string;
    value: Tag;
  };
}

/**
 * Открывает соединение и доводит схему до `SCHEMA_VERSION`.
 *
 * Имя БД параметризовано, чтобы тесты работали на изолированных базах
 * (`fake-indexeddb` + уникальное имя), не мешая друг другу.
 */
export async function openTfdDatabase(name: string = DB_NAME): Promise<IDBPDatabase<TfdDatabase>> {
  const db = await openDB<TfdDatabase>(name, SCHEMA_VERSION, {
    upgrade(database, oldVersion) {
      if (oldVersion < 1) {
        const entries = database.createObjectStore('entries', { keyPath: 'id' });
        entries.createIndex('createdAt', 'createdAt');
        // Индекс по mood пропускает записи с mood === null: null не является
        // валидным ключом IndexedDB, и это именно то, что нужно фильтру.
        entries.createIndex('mood', 'mood');
        database.createObjectStore('meta', { keyPath: 'key' });
      }
      if (oldVersion < 2) {
        // Словарь тегов (ADR-008): key = normalizeTag(display), уникальный.
        database.createObjectStore('tags', { keyPath: 'key' });
      }
    },
  });

  await ensureSchemaVersion(db);
  // v1→v2: перенос людей/ситуаций/целей в теги. Идемпотентно (ADR-008).
  await migrateLegacyTagFields(db);
  return db;
}

/**
 * Одноразовая миграция v1→v2 (ADR-008): плоские поля `people/situations/goals`
 * переносятся в словарь `tags` и массив ключей `Entry.tags`, старые поля
 * удаляются. Идемпотентна: записи без этих полей не трогаются, повторный запуск
 * ничего не делает. Возвращает число перенесённых записей.
 */
export async function migrateLegacyTagFields(db: IDBPDatabase<TfdDatabase>): Promise<number> {
  const raw = (await db.getAll('entries')) as unknown as Record<string, unknown>[];
  const legacy = raw.filter(
    (entry) => 'people' in entry || 'situations' in entry || 'goals' in entry,
  );
  if (legacy.length === 0) return 0;

  const now = Date.now();
  const dict = new Map<string, Tag>();
  for (const tag of await db.getAll('tags')) dict.set(tag.key, tag);

  const ensure = (value: string, kind: TagKind): string | null => {
    const key = normalizeTag(value);
    if (key === '') return null;
    if (!dict.has(key)) {
      dict.set(key, { key, display: value.trim(), group: null, kind, createdAt: now });
    }
    return key;
  };

  const updates: Record<string, unknown>[] = [];
  const touched = new Set<string>();
  for (const entry of legacy) {
    const keys = new Set<string>();
    const collect = (field: string, kind: TagKind): void => {
      const values = entry[field];
      if (!Array.isArray(values)) return;
      for (const value of values) {
        if (typeof value !== 'string') continue;
        const key = ensure(value, kind);
        if (key !== null) keys.add(key);
      }
    };
    collect('people', 'person');
    collect('situations', 'situation');
    collect('goals', 'goal');
    if (Array.isArray(entry.tags)) {
      for (const value of entry.tags) {
        if (typeof value === 'string') keys.add(value);
      }
    }

    const next: Record<string, unknown> = { ...entry, tags: [...keys] };
    delete next.people;
    delete next.situations;
    delete next.goals;
    updates.push(next);
    for (const key of keys) touched.add(key);
  }

  const tx = db.transaction(['entries', 'tags'], 'readwrite');
  const entryStore = tx.objectStore('entries');
  const tagStore = tx.objectStore('tags');
  const writes: Promise<unknown>[] = [];
  for (const key of touched) {
    const tag = dict.get(key);
    if (tag !== undefined) writes.push(tagStore.put(tag));
  }
  for (const entry of updates) writes.push(entryStore.put(entry as unknown as Entry));
  await Promise.all(writes);
  await tx.done;
  return updates.length;
}

/**
 * Читает `schemaVersion` и проставляет его при первом запуске.
 * Возвращает актуальную версию, чтобы вызывающий код мог показать её в UI.
 */
export async function ensureSchemaVersion(db: IDBPDatabase<TfdDatabase>): Promise<number> {
  const stored = await getMeta<number>(db, META_KEYS.schemaVersion);
  if (stored === SCHEMA_VERSION) return stored;

  // Будущие версии добавляют ветки сюда (v1 → v2 → …), проставляя миграции
  // выше по коду. Сейчас схема одна.
  await setMeta(db, META_KEYS.schemaVersion, SCHEMA_VERSION);
  return SCHEMA_VERSION;
}

export async function getMeta<T>(
  db: IDBPDatabase<TfdDatabase>,
  key: MetaKey,
): Promise<T | undefined> {
  const record = await db.get('meta', key);
  return record === undefined ? undefined : (record.value as T);
}

export async function setMeta(
  db: IDBPDatabase<TfdDatabase>,
  key: MetaKey,
  value: unknown,
): Promise<void> {
  await db.put('meta', { key, value });
}

/** Удаляет все записи `meta` — используется в тестах и при откате настроек. */
export async function clearMeta(db: IDBPDatabase<TfdDatabase>): Promise<void> {
  await db.clear('meta');
}
