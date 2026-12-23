import { describe, expect, it } from 'vitest';
import {
  META_KEYS,
  SCHEMA_VERSION,
  clearMeta,
  getMeta,
  openTfdDatabase,
  setMeta,
} from '@/storage/db';

let counter = 0;

function uniqueDbName(): string {
  counter += 1;
  return `tfd-test-${String(Date.now())}-${String(counter)}`;
}

describe('openTfdDatabase', () => {
  it('создаёт сторы entries, meta и tags с индексами createdAt и mood', async () => {
    const db = await openTfdDatabase(uniqueDbName());

    expect(Array.from(db.objectStoreNames).sort()).toEqual(['entries', 'meta', 'tags']);

    const tx = db.transaction(['entries', 'tags']);
    const store = tx.objectStore('entries');
    expect(store.keyPath).toBe('id');
    expect(Array.from(store.indexNames).sort()).toEqual(['createdAt', 'mood']);
    expect(tx.objectStore('tags').keyPath).toBe('key');
    await tx.done;

    db.close();
  });

  it('проставляет schemaVersion при первом открытии', async () => {
    const name = uniqueDbName();
    const db = await openTfdDatabase(name);

    expect(await getMeta<number>(db, META_KEYS.schemaVersion)).toBe(SCHEMA_VERSION);
    db.close();
  });

  it('повторно открывает базу без повторного upgrade и сохраняет meta', async () => {
    const name = uniqueDbName();
    const first = await openTfdDatabase(name);
    await setMeta(first, META_KEYS.settings, { theme: 'light' });
    first.close();

    const second = await openTfdDatabase(name);
    expect(await getMeta<{ theme: string }>(second, META_KEYS.settings)).toEqual({
      theme: 'light',
    });
    expect(await getMeta<number>(second, META_KEYS.schemaVersion)).toBe(SCHEMA_VERSION);
    second.close();
  });

  it('getMeta возвращает undefined для отсутствующего ключа, clearMeta чистит стор', async () => {
    const db = await openTfdDatabase(uniqueDbName());
    expect(await getMeta(db, META_KEYS.legacyBackup)).toBeUndefined();

    await setMeta(db, META_KEYS.legacyBackup, '[{"id":0}]');
    expect(await getMeta<string>(db, META_KEYS.legacyBackup)).toBe('[{"id":0}]');

    await clearMeta(db);
    expect(await getMeta<string>(db, META_KEYS.legacyBackup)).toBeUndefined();
    db.close();
  });
});
