import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Entry, Mood } from '@/entities/entry/schema';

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
export const SCHEMA_VERSION = 1;

/** Служебные ключи в сторе `meta`. */
export const META_KEYS = {
  schemaVersion: 'schemaVersion',
  settings: 'settings',
  mlState: 'mlState',
  mlConsent: 'mlConsent',
  theme: 'theme',
  legacyBackup: 'legacyBackup',
  lastMigration: 'lastMigration',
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
    },
  });

  await ensureSchemaVersion(db);
  return db;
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
