import { describe, expect, it } from 'vitest';
import { openTfdDatabase } from '@/storage/db';
import { createEntriesRepo } from '@/storage/entries-repo';
import { mergeTags } from '@/storage/merge-tags';
import { loadTagAliases, loadTagMerges } from '@/storage/tag-aliases';
import { createTagsRepo } from '@/storage/tags-repo';

let counter = 0;

async function setup() {
  counter += 1;
  const db = await openTfdDatabase(`tfd-merge-${String(Date.now())}-${String(counter)}`);
  return { db, entries: createEntriesRepo(db), tags: createTagsRepo(db) };
}

const person = (key: string, display: string) => ({
  key,
  display,
  group: null,
  kind: 'person' as const,
  createdAt: 1,
});

describe('mergeTags (Фаза 5)', () => {
  it('переносит записи на целевой тег, удаляет источник, пишет алиас и лог', async () => {
    const { db, entries, tags } = await setup();
    await tags.put(person('маша', 'Маша'));
    await tags.put(person('мария', 'Мария'));
    const a = await entries.create({ tags: ['маша', 'работа'] });
    const b = await entries.create({ tags: ['мария'] });
    const c = await entries.create({ tags: ['работа'] });

    const result = await mergeTags(db, entries, tags, 'маша', 'мария');

    expect(result.entriesUpdated).toBe(1);
    expect((await entries.get(a.id))?.tags).toEqual(['мария', 'работа']);
    expect((await entries.get(b.id))?.tags).toEqual(['мария']);
    expect((await entries.get(c.id))?.tags).toEqual(['работа']);
    expect(await tags.get('маша')).toBeUndefined();
    expect(await tags.get('мария')).toBeDefined();
    expect(await loadTagAliases(db)).toEqual({ маша: 'мария' });
    const log = await loadTagMerges(db);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ from: 'маша', to: 'мария' });
    db.close();
  });

  it('схлопывает дубль, когда запись содержит оба тега', async () => {
    const { db, entries, tags } = await setup();
    await tags.put(person('маша', 'Маша'));
    await tags.put(person('мария', 'Мария'));
    const a = await entries.create({ tags: ['маша', 'мария'] });

    await mergeTags(db, entries, tags, 'маша', 'мария');

    expect((await entries.get(a.id))?.tags).toEqual(['мария']);
    db.close();
  });

  it('отказывает при объединении тега с самим собой или несуществующего', async () => {
    const { db, entries, tags } = await setup();
    await tags.put(person('маша', 'Маша'));

    await expect(mergeTags(db, entries, tags, 'маша', 'маша')).rejects.toThrow();
    await expect(mergeTags(db, entries, tags, 'маша', 'нет')).rejects.toThrow();
    db.close();
  });
});
