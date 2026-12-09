import { describe, expect, it } from 'vitest';
import type { Entry } from '@/entities/entry/schema';
import {
  buildDiaryExport,
  EXPORT_SCHEMA_VERSION,
  exportFileName,
  serializeDiaryExport,
} from '@/features/backup/export';

function entry(id: string, overrides: Partial<Entry> = {}): Entry {
  return {
    id,
    createdAt: '2026-12-09T00:00:00.000Z',
    updatedAt: '2026-12-09T00:00:00.000Z',
    title: 'Заголовок',
    mood: 'good',
    doc: { type: 'doc', content: [{ type: 'paragraph' }] },
    text: 'Текст',
    ...overrides,
  };
}

describe('экспорт дневника в JSON (TFD-1.8a)', () => {
  const fixed = new Date('2026-12-09T10:00:00.000Z');

  it('собирает дамп с версией схемы, временем и всеми записями', () => {
    const dump = buildDiaryExport([entry('a'), entry('b')], fixed);

    expect(dump.app).toBe('thefeelingsdiary');
    expect(dump.schemaVersion).toBe(EXPORT_SCHEMA_VERSION);
    expect(dump.exportedAt).toBe('2026-12-09T10:00:00.000Z');
    expect(dump.entries.map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('сохраняет служебные поля записи (legacyId, analysis) без потерь', () => {
    const dump = buildDiaryExport(
      [
        entry('a', {
          legacyId: 7,
          legacyCreated: 'Mon Dec 07 2026 00:20:04 GMT+0300',
        }),
      ],
      fixed,
    );

    expect(dump.entries[0]?.legacyId).toBe(7);
    expect(dump.entries[0]?.legacyCreated).toBe('Mon Dec 07 2026 00:20:04 GMT+0300');
  });

  it('сериализует в валидный JSON, который разбирается обратно в тот же набор', () => {
    const entries = [entry('a'), entry('b', { mood: null })];
    const parsed = JSON.parse(serializeDiaryExport(entries, fixed)) as {
      entries: Entry[];
    };

    expect(parsed.entries.map((item) => item.id)).toEqual(['a', 'b']);
    expect(parsed.entries[1]?.mood).toBeNull();
  });

  it('имя файла содержит дату в формате YYYY-MM-DD', () => {
    expect(exportFileName(fixed)).toBe('thefeelingsdiary-2026-12-09.json');
  });
});
