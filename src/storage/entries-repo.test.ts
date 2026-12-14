import { describe, expect, it } from 'vitest';
import type { Mood, TipTapDoc } from '@/entities/entry/schema';
import { openTfdDatabase } from '@/storage/db';
import { InvalidEntryError, createEntriesRepo, createEntryId } from '@/storage/entries-repo';

let counter = 0;

async function setup() {
  counter += 1;
  const db = await openTfdDatabase(`tfd-repo-${String(Date.now())}-${String(counter)}`);
  return { db, repo: createEntriesRepo(db) };
}

const docWithText = (text: string): TipTapDoc => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

describe('createEntriesRepo — CRUD', () => {
  it('создаёт запись с разумными значениями по умолчанию', async () => {
    const { db, repo } = await setup();

    const entry = await repo.create();

    expect(entry.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(entry.title).toBe('');
    expect(entry.mood).toBeNull();
    expect(entry.text).toBe('');
    expect(entry.doc).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] });
    expect(await repo.get(entry.id)).toEqual(entry);
    db.close();
  });

  it('выводит text из документа и сохраняет заголовок и настроение', async () => {
    const { db, repo } = await setup();

    const entry = await repo.create({
      title: 'Вечер',
      mood: 'terrible',
      doc: docWithText('устал'),
    });

    expect(entry.text).toBe('устал');
    expect(entry.mood).toBe('terrible');
    expect(entry.title).toBe('Вечер');
    db.close();
  });

  it('get возвращает undefined для неизвестного id', async () => {
    const { db, repo } = await setup();
    expect(await repo.get('нет-такой')).toBeUndefined();
    db.close();
  });

  it('listAll отдаёт записи от новых к старым независимо от порядка вставки', async () => {
    const { db, repo } = await setup();

    await repo.create({ title: 'сентябрь', createdAt: new Date('2026-09-10T10:00:00Z') });
    await repo.create({ title: 'декабрь', createdAt: new Date('2026-12-01T10:00:00Z') });
    await repo.create({ title: 'октябрь', createdAt: new Date('2026-10-05T10:00:00Z') });

    expect((await repo.listAll()).map((entry) => entry.title)).toEqual([
      'декабрь',
      'октябрь',
      'сентябрь',
    ]);
    db.close();
  });

  it('update пересчитывает text и updatedAt', async () => {
    const { db, repo } = await setup();
    const entry = await repo.create({ doc: docWithText('старый текст') });

    const updated = await repo.update(entry.id, {
      doc: docWithText('новый текст'),
      title: 'Правка',
    });

    expect(updated?.text).toBe('новый текст');
    expect(updated?.title).toBe('Правка');
    expect(updated?.createdAt).toBe(entry.createdAt);
    expect(Date.parse(updated?.updatedAt ?? '')).toBeGreaterThanOrEqual(
      Date.parse(entry.updatedAt),
    );
    db.close();
  });

  it('сохраняет ссылки, людей, ситуации и цели при создании', async () => {
    const { db, repo } = await setup();

    const entry = await repo.create({
      links: ['https://example.com/post'],
      people: ['Аня', 'Борис'],
      situations: ['работа'],
      goals: ['спорт'],
    });

    expect(entry.links).toEqual(['https://example.com/post']);
    expect(entry.people).toEqual(['Аня', 'Борис']);
    expect(entry.situations).toEqual(['работа']);
    expect(entry.goals).toEqual(['спорт']);
    expect(await repo.get(entry.id)).toEqual(entry);
    db.close();
  });

  it('update заменяет теги и ссылки, включая очистку до пустого массива', async () => {
    const { db, repo } = await setup();
    const entry = await repo.create({ people: ['Аня'], goals: ['спорт'] });

    const updated = await repo.update(entry.id, {
      people: ['Аня', 'Борис'],
      goals: [],
      links: ['https://a.example/page'],
    });

    expect(updated?.people).toEqual(['Аня', 'Борис']);
    expect(updated?.goals).toEqual([]);
    expect(updated?.links).toEqual(['https://a.example/page']);
    db.close();
  });

  it('update без новых полей сохраняет прежние теги', async () => {
    const { db, repo } = await setup();
    const entry = await repo.create({ situations: ['дорога'] });

    const updated = await repo.update(entry.id, { title: 'новое' });

    expect(updated?.situations).toEqual(['дорога']);
    db.close();
  });

  it('update неизвестного id возвращает undefined и ничего не создаёт', async () => {
    const { db, repo } = await setup();
    expect(await repo.update('нет-такой', { title: 'x' })).toBeUndefined();
    expect(await repo.count()).toBe(0);
    db.close();
  });

  it('remove удаляет запись', async () => {
    const { db, repo } = await setup();
    const entry = await repo.create();

    await repo.remove(entry.id);

    expect(await repo.get(entry.id)).toBeUndefined();
    expect(await repo.count()).toBe(0);
    db.close();
  });
});

describe('createEntriesRepo — батч и валидация', () => {
  it('putMany пишет пачку в одной транзакции', async () => {
    const { db, repo } = await setup();
    const entries = await Promise.all([
      repo.create({ title: 'a' }),
      repo.create({ title: 'b' }),
      repo.create({ title: 'c' }),
    ]);

    const written = await repo.putMany(entries);

    expect(written).toBe(3);
    expect(await repo.count()).toBe(3);
    db.close();
  });

  it('put отвергает запись вне схемы (legacy-цвет вместо Mood)', async () => {
    const { db, repo } = await setup();
    const entry = await repo.create();

    await expect(repo.put({ ...entry, mood: 'green' as Mood })).rejects.toBeInstanceOf(
      InvalidEntryError,
    );
    db.close();
  });

  it('putMany ничего не пишет, если хотя бы одна запись невалидна', async () => {
    const { db, repo } = await setup();
    const good = await repo.create({ title: 'ok' });
    const bad = { ...good, id: 'bad', mood: 'green' as Mood };

    await expect(repo.putMany([good, bad])).rejects.toBeInstanceOf(InvalidEntryError);
    expect(await repo.count()).toBe(1);
    db.close();
  });

  it('индекс mood не содержит записей с mood: null', async () => {
    const { db, repo } = await setup();
    await repo.create({ title: 'без настроения' });
    await repo.create({ title: 'хорошо', mood: 'good' });

    const byMood = await db.getAllFromIndex('entries', 'mood', 'good');

    expect(byMood.map((entry) => entry.title)).toEqual(['хорошо']);
    db.close();
  });

  it('clearAnalyses убирает кэш анализа, оставляя записи', async () => {
    const { db, repo } = await setup();
    const entry = await repo.create();
    await repo.put({
      ...entry,
      analysis: {
        textHash: 'h',
        source: 'rules',
        mood: 'good',
        confidence: 0.5,
        provenance: {},
        createdAt: '2026-12-13T00:00:00Z',
      },
    });
    expect((await repo.get(entry.id))?.analysis).toBeDefined();

    const cleared = await repo.clearAnalyses();
    expect(cleared).toBe(1);
    expect((await repo.get(entry.id))?.analysis).toBeUndefined();
    expect(await repo.count()).toBe(1);
    db.close();
  });
});

describe('createEntryId', () => {
  it('возвращает уникальные uuid v4', () => {
    const first = createEntryId();
    const second = createEntryId();

    expect(first).not.toBe(second);
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
