import { describe, expect, it } from 'vitest';
import type { Entry } from '@/entities/entry/schema';
import { serializeDiaryExport } from '@/features/backup/export';
import { importDiary, parseDiaryImport, type ImportTarget } from '@/features/backup/import';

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
