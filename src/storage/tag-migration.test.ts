import { describe, expect, it } from 'vitest';
import type { Entry } from '@/entities/entry/schema';
import { migrateLegacyTagFields, openTfdDatabase } from '@/storage/db';
import { createTagsRepo } from '@/storage/tags-repo';

let counter = 0;

async function setup() {
  counter += 1;
  return openTfdDatabase(`tfd-tagmig-${String(Date.now())}-${String(counter)}`);
}

function legacyEntry(id: string, overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    id,
    createdAt: '2026-12-07T09:00:00.000Z',
    updatedAt: '2026-12-07T09:00:00.000Z',
    title: '',
    mood: null,
    doc: { type: 'doc', content: [{ type: 'paragraph' }] },
    text: '',
    ...overrides,
  };
}

describe('migrateLegacyTagFields (v1→v2, ADR-008)', () => {
  it('переносит people/situations/goals в словарь и ключи записи', async () => {
    const db = await setup();
    await db.put(
      'entries',
      legacyEntry('e1', {
        people: ['Аня', 'аня'],
        situations: ['Работа'],
        goals: ['Спорт'],
      }) as unknown as Entry,
    );

    expect(await migrateLegacyTagFields(db)).toBe(1);

    const entry = await db.get('entries', 'e1');
    expect(entry?.tags).toEqual(['аня', 'работа', 'спорт']);
    expect('people' in (entry ?? {})).toBe(false);
    expect('situations' in (entry ?? {})).toBe(false);
    expect('goals' in (entry ?? {})).toBe(false);

    const tags = createTagsRepo(db);
    expect(await tags.get('аня')).toMatchObject({ key: 'аня', display: 'Аня', kind: 'person' });
    expect(await tags.get('работа')).toMatchObject({
      key: 'работа',
      display: 'Работа',
      kind: 'situation',
    });
    expect(await tags.get('спорт')).toMatchObject({ key: 'спорт', display: 'Спорт', kind: 'goal' });
    db.close();
  });

  it('идемпотентна: повторный запуск ничего не меняет', async () => {
    const db = await setup();
    await db.put('entries', legacyEntry('e1', { people: ['Аня'] }) as unknown as Entry);

    expect(await migrateLegacyTagFields(db)).toBe(1);
    expect(await migrateLegacyTagFields(db)).toBe(0);
    db.close();
  });

  it('записи без старых полей не трогает', async () => {
    const db = await setup();
    await db.put('entries', legacyEntry('e1', { tags: ['аня'] }) as unknown as Entry);

    expect(await migrateLegacyTagFields(db)).toBe(0);
    db.close();
  });
});
