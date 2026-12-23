import { describe, expect, it } from 'vitest';
import type { Entry } from '@/entities/entry/schema';
import type { Tag } from '@/entities/tag/schema';
import { serializeDiaryExport } from '@/features/backup/export';
import {
  importDiary,
  importTags,
  parseDiaryImport,
  type ImportTarget,
} from '@/features/backup/import';

const CREATED_AT = new Date(2026, 11, 9, 12, 0, 0).toISOString();

function entry(id: string, overrides: Partial<Entry> = {}): Entry {
  return {
    id,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    title: 'Заголовок',
    mood: 'good',
    doc: { type: 'doc', content: [{ type: 'paragraph' }] },
    text: 'Текст',
    ...overrides,
  };
}

/** Заглушка репозитория: копит записанные записи в памяти. */
function memoryRepo(): { stored: Entry[]; repo: ImportTarget } {
  const stored: Entry[] = [];
  const repo: ImportTarget = {
    putMany: (entries) => {
      stored.push(...entries);
      return Promise.resolve(entries.length);
    },
  };
  return { stored, repo };
}

describe('JSON-импорт (TFD-1.8)', () => {
  it('round-trip: экспорт → импорт даёт идентичный набор', async () => {
    const entries = [entry('a'), entry('b', { mood: null })];
    const text = serializeDiaryExport(entries, new Date('2026-12-09T10:00:00.000Z'));

    const parsed = parseDiaryImport(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const { stored, repo } = memoryRepo();
    const report = await importDiary(repo, parsed.entries, new Set());

    expect(report.imported).toBe(2);
    expect(report.total).toBe(2);
    expect(report.skipped).toBe(0);
    expect(report.invalid).toBe(0);
    expect(stored.map((item) => item.id)).toEqual(['a', 'b']);
    expect(stored[1]?.mood).toBeNull();
  });

  it('чужой или битый файл не доходит до хранилища', () => {
    expect(parseDiaryImport('not json').ok).toBe(false);
    expect(parseDiaryImport('{"foo":1}').ok).toBe(false);
    expect(
      parseDiaryImport('{"app":"other","schemaVersion":1,"exportedAt":"","entries":[]}').ok,
    ).toBe(false);
  });

  it('пропускает дубли по id и невалидные записи, импортирует остальное', async () => {
    const { stored, repo } = memoryRepo();
    const report = await importDiary(repo, [entry('a'), entry('a'), { id: 'broken' }], new Set());

    expect(report.total).toBe(3);
    expect(report.imported).toBe(1);
    expect(report.skipped).toBe(1);
    expect(report.invalid).toBe(1);
    expect(stored.map((item) => item.id)).toEqual(['a']);
  });

  it('существующие id считаются конфликтом и не перезаписываются', async () => {
    const { stored, repo } = memoryRepo();
    const report = await importDiary(repo, [entry('a')], new Set(['a']));

    expect(report.imported).toBe(0);
    expect(report.skipped).toBe(1);
    expect(stored).toEqual([]);
  });
});

describe('importTags (ADR-008)', () => {
  it('импортирует валидные теги и пропускает битые', async () => {
    const stored: Tag[] = [];
    const target = {
      ensure: (tag: Tag) => {
        stored.push(tag);
        return Promise.resolve(tag);
      },
    };

    const count = await importTags(target, [
      { key: 'маша', display: 'Маша', group: null, kind: 'person', createdAt: 1 },
      { key: '', display: '', group: null, kind: null, createdAt: 1 },
    ]);

    expect(count).toBe(1);
    expect(stored.map((tag) => tag.key)).toEqual(['маша']);
  });
});

describe('импорт legacy-записей (people/situations/goals → tags, ADR-008)', () => {
  it('конвертирует старые поля в ключи тегов и словарь', async () => {
    const { stored, repo } = memoryRepo();
    const legacy = {
      ...entry('a'),
      people: ['Аня', 'аня'],
      situations: ['Работа'],
      goals: ['Спорт'],
    };

    const report = await importDiary(repo, [legacy], new Set());

    expect(report.imported).toBe(1);
    expect(stored[0]?.tags).toEqual(['аня', 'работа', 'спорт']);
    expect(stored[0]).not.toHaveProperty('people');
    expect(
      report.tags
        .map((tag) => `${tag.key}:${tag.kind ?? ''}`)
        .sort((left, right) => left.localeCompare(right)),
    ).toEqual(['аня:person', 'работа:situation', 'спорт:goal']);
  });
});
