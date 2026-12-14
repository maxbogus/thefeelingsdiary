import { describe, expect, it } from 'vitest';
import {
  EntrySchema,
  MoodSchema,
  docToPlaintext,
  emptyDoc,
  isEntry,
  type Entry,
  type TipTapDoc,
  type TipTapNode,
} from '@/entities/entry/schema';

const paragraph = (text: string): TipTapNode => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
});

function makeEntry(overrides: Partial<Entry> = {}): Entry {
  return {
    id: 'entry-1',
    createdAt: '2026-12-07T09:00:00.000Z',
    updatedAt: '2026-12-07T09:00:00.000Z',
    title: 'Заголовок',
    mood: 'good',
    doc: { type: 'doc', content: [paragraph('привет')] },
    text: 'привет',
    ...overrides,
  };
}

describe('MoodSchema', () => {
  it('принимает три состояния и отвергает legacy-цвета', () => {
    expect(MoodSchema.safeParse('good').success).toBe(true);
    expect(MoodSchema.safeParse('normal').success).toBe(true);
    expect(MoodSchema.safeParse('terrible').success).toBe(true);
    expect(MoodSchema.safeParse('green').success).toBe(false);
  });
});

describe('EntrySchema', () => {
  it('принимает запись из SPEC §3', () => {
    expect(EntrySchema.safeParse(makeEntry()).success).toBe(true);
  });

  it('принимает пустой заголовок, пустой текст и mood: null (US-3)', () => {
    const entry = makeEntry({ title: '', text: '', mood: null, doc: emptyDoc() });
    expect(EntrySchema.safeParse(entry).success).toBe(true);
  });

  it('требует doc с типом "doc"', () => {
    const broken = { ...makeEntry(), doc: { type: 'paragraph' } };
    expect(EntrySchema.safeParse(broken).success).toBe(false);
  });

  it('isEntry работает как guard на неизвестных данных', () => {
    expect(isEntry(makeEntry())).toBe(true);
    expect(isEntry({ id: 1 })).toBe(false);
    expect(isEntry(null)).toBe(false);
  });

  it('сохраняет legacyId и legacyCreated при миграции', () => {
    const entry = makeEntry({ legacyId: 0, legacyCreated: 'Mon Dec 07 2026 00:20:04 GMT+0300' });
    const parsed = EntrySchema.safeParse(entry);
    expect(parsed.success && parsed.data.legacyCreated).toBe('Mon Dec 07 2026 00:20:04 GMT+0300');
  });

  it('принимает ссылки, людей, ситуации и цели', () => {
    const entry = makeEntry({
      links: ['https://example.com/post'],
      people: ['Аня'],
      situations: ['работа'],
      goals: ['спорт'],
    });
    const parsed = EntrySchema.safeParse(entry);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.links).toEqual(['https://example.com/post']);
      expect(parsed.data.people).toEqual(['Аня']);
      expect(parsed.data.situations).toEqual(['работа']);
      expect(parsed.data.goals).toEqual(['спорт']);
    }
  });

  it('не требует новых полей (обратная совместимость со старыми записями)', () => {
    const parsed = EntrySchema.safeParse(makeEntry());
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.links).toBeUndefined();
      expect(parsed.data.people).toBeUndefined();
    }
  });

  it('отвергает не-URL в ссылках', () => {
    expect(EntrySchema.safeParse(makeEntry({ links: ['не ссылка'] })).success).toBe(false);
  });

  it('отвергает пустые теги людей/ситуаций/целей', () => {
    expect(EntrySchema.safeParse(makeEntry({ people: [''] })).success).toBe(false);
    expect(EntrySchema.safeParse(makeEntry({ situations: ['   '] })).success).toBe(false);
    expect(EntrySchema.safeParse(makeEntry({ goals: [''] })).success).toBe(false);
  });
});

describe('docToPlaintext', () => {
  it('склеивает блоки через \\n, как DraftJS getPlainText()', () => {
    const doc: TipTapDoc = {
      type: 'doc',
      content: [paragraph('первая строка'), paragraph('вторая строка')],
    };
    expect(docToPlaintext(doc)).toBe('первая строка\nвторая строка');
  });

  it('возвращает пустую строку для пустого документа и сохраняет пустые блоки', () => {
    expect(docToPlaintext(emptyDoc())).toBe('');
    expect(
      docToPlaintext({ type: 'doc', content: [{ type: 'paragraph' }, { type: 'paragraph' }] }),
    ).toBe('\n');
  });

  it('разворачивает списки и цитаты, текст идёт построчно', () => {
    const doc: TipTapDoc = {
      type: 'doc',
      content: [
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'раз' }] }],
            },
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'два' }] }],
            },
          ],
        },
        {
          type: 'blockquote',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'цитата' }] }],
        },
      ],
    };
    expect(docToPlaintext(doc)).toBe('раз\nдва\nцитата');
  });

  it('не смешивает блоки с разными стилями внутри одного параграфа', () => {
    const doc: TipTapDoc = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: 'Заголовок', marks: [{ type: 'bold' }] }],
        },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'обычный ' },
            { type: 'text', text: 'жирный', marks: [{ type: 'bold' }] },
          ],
        },
      ],
    };
    expect(docToPlaintext(doc)).toBe('Заголовок\nобычный жирный');
  });

  it('сохраняет переводы строк внутри codeBlock', () => {
    const doc: TipTapDoc = {
      type: 'doc',
      content: [{ type: 'codeBlock', content: [{ type: 'text', text: 'a\nb' }] }],
    };
    expect(docToPlaintext(doc)).toBe('a\nb');
  });
});
