import { describe, expect, it } from 'vitest';
import type { Entry } from '@/entities/entry/schema';
import { buildDiaryMarkdown, markdownFileName } from '@/features/backup/markdown';

// Локальный полдень: `formatDate`/`groupByMonth` считают по локальной дате,
// так что тест не зависит от часового пояса машины.
const CREATED_AT = new Date(2026, 11, 9, 12, 0, 0).toISOString();

function entry(id: string, overrides: Partial<Entry> = {}): Entry {
  return {
    id,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    title: 'Заголовок',
    mood: 'good',
    doc: { type: 'doc', content: [{ type: 'paragraph' }] },
    text: 'Текст записи',
    ...overrides,
  };
}

describe('Markdown-экспорт (TFD-1.8)', () => {
  it('содержит месяц, день, заголовок, настроение и текст', () => {
    const md = buildDiaryMarkdown([entry('a')], new Date(2026, 11, 9, 10, 0, 0));

    expect(md).toContain('# The Feelings Diary');
    expect(md).toContain('## Декабрь 2026');
    expect(md).toContain('### 09.12.2026');
    expect(md).toContain('**Заголовок**');
    expect(md).toContain('_Настроение: Хорошо_');
    expect(md).toContain('Текст записи');
  });

  it('пустой заголовок становится «Без названия», без настроения — без строки настроения', () => {
    const md = buildDiaryMarkdown([entry('a', { title: '   ', mood: null })]);

    expect(md).toContain('**Без названия**');
    expect(md).not.toContain('Настроение:');
  });

  it('группирует записи одного дня под одним заголовком дня', () => {
    const md = buildDiaryMarkdown([entry('a'), entry('b')]);
    const dayHeaders = md.match(/### \d{2}\.\d{2}\.\d{4}/g) ?? [];

    expect(dayHeaders).toHaveLength(1);
  });

  it('выводит ссылки записи отдельными строками Markdown', () => {
    const md = buildDiaryMarkdown([entry('a', { links: ['https://example.com/x'] })]);

    expect(md).toContain('- [https://example.com/x](https://example.com/x)');
  });

  it('выводит теги записи через display из словаря', () => {
    const md = buildDiaryMarkdown(
      [entry('a', { tags: ['маша'] })],
      new Date(2026, 11, 9, 10, 0, 0),
      [{ key: 'маша', display: 'Маша', group: null, kind: 'person', createdAt: 1 }],
    );

    expect(md).toContain('_Теги: Маша_');
  });

  it('имя файла содержит UTC-дату в формате YYYY-MM-DD', () => {
    expect(markdownFileName(new Date(Date.UTC(2026, 11, 9, 10, 0, 0)))).toBe(
      'thefeelingsdiary-2026-12-09.md',
    );
  });
});
