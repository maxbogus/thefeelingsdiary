import { describe, expect, it } from 'vitest';
import { tagFromInput } from '@/entities/tag/schema';
import { openTfdDatabase } from '@/storage/db';
import { createTagsRepo, indexTags } from '@/storage/tags-repo';

let counter = 0;

async function setup() {
  counter += 1;
  const db = await openTfdDatabase(`tfd-tags-${String(Date.now())}-${String(counter)}`);
  return { db, repo: createTagsRepo(db) };
}

describe('createTagsRepo', () => {
  it('put/get/listAll/remove', async () => {
    const { db, repo } = await setup();
    const tag = { key: 'аня', display: 'Аня', group: null, kind: 'person' as const, createdAt: 1 };

    await repo.put(tag);
    expect(await repo.get('аня')).toEqual(tag);
    expect(await repo.listAll()).toEqual([tag]);

    await repo.remove('аня');
    expect(await repo.get('аня')).toBeUndefined();
    db.close();
  });

  it('ensure не перезаписывает существующий тег', async () => {
    const { db, repo } = await setup();
    await repo.put({ key: 'аня', display: 'Аня', group: null, kind: 'person', createdAt: 1 });

    const again = await repo.ensure({
      key: 'аня',
      display: 'аня',
      group: 'x',
      kind: null,
      createdAt: 2,
    });

    expect(again.display).toBe('Аня');
    expect(again.kind).toBe('person');
    db.close();
  });

  it('indexTags даёт O(1)-индекс по ключу', () => {
    const tag = tagFromInput('#Маша', 5);
    expect(tag).not.toBeNull();
    if (tag === null) return;

    const index = indexTags([tag]);
    expect(index.get('маша')?.display).toBe('Маша');
  });
});
