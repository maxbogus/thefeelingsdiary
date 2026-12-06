import { describe, expect, it } from 'vitest';
import type { TipTapNode } from '@/entities/entry/schema';
import { LEGACY_FIXTURES, type LegacyFixture } from '@/features/migration/__fixtures__/legacy';
import { draftPlaintext, draftRawToTipTap } from '@/features/migration/draft-to-tiptap';
import { DraftRawSchema, LegacyEntriesSchema } from '@/features/migration/legacy.schema';

function parseFixture(fixture: LegacyFixture): ReturnType<typeof LegacyEntriesSchema.parse> {
  const parsed = LegacyEntriesSchema.safeParse(fixture.payload);
  if (!parsed.success) {
    throw new Error(`Фикстура ${fixture.name} не проходит схему: ${parsed.error.message}`);
  }
  return parsed.data;
}

function contentText(node: TipTapNode): string {
  return (node.content ?? []).map((child) => child.text ?? contentText(child)).join('');
}

describe('draftRawToTipTap — golden-фикстуры', () => {
  for (const fixture of LEGACY_FIXTURES) {
    it(`${fixture.name}: plaintext совпадает побайтово, неподдержанное в отчёте`, () => {
      const entries = parseFixture(fixture);
      const unsupported: string[] = [];

      entries.forEach((legacy, index) => {
        const raw = DraftRawSchema.parse(JSON.parse(legacy.content) as unknown);
        const result = draftRawToTipTap(raw);

        const expected = fixture.expectedPlaintext[index];
        expect(expected, 'фикстура должна описывать каждую запись').toBeDefined();
        expect(draftPlaintext(raw)).toBe(expected);
        expect(result.plaintext).toBe(expected);
        unsupported.push(...result.unsupported);
      });

      expect(unsupported).toEqual([...fixture.expectedUnsupported]);
    });
  }
});

describe('draftRawToTipTap — структура', () => {
  const convert = (payload: unknown) => {
    const legacy = LegacyEntriesSchema.parse(payload)[0];
    if (legacy === undefined) throw new Error('нужна хотя бы одна запись');
    return draftRawToTipTap(DraftRawSchema.parse(JSON.parse(legacy.content) as unknown));
  };

  const fixture = (name: string): LegacyFixture => {
    const found = LEGACY_FIXTURES.find((item) => item.name === name);
    if (found === undefined) throw new Error(`нет фикстуры ${name}`);
    return found;
  };

  it('simple: один абзац с текстом', () => {
    const { doc } = convert(fixture('simple').payload);
    expect(doc.type).toBe('doc');
    expect(doc.content).toHaveLength(1);
    expect(doc.content?.[0]?.type).toBe('paragraph');
    expect(doc.content?.[0]?.content?.[0]).toEqual({ type: 'text', text: 'hello diary' });
  });

  it('formatting: пересекающиеся стили дают несколько marks на одном куске', () => {
    const { doc } = convert(fixture('formatting').payload);
    const nodes = doc.content?.[0]?.content ?? [];

    const boldItalic = nodes.find((node) => node.text === 'жирный');
    expect(boldItalic?.marks?.map((mark) => mark.type).sort()).toEqual(['bold', 'italic']);

    const code = nodes.find((node) => node.text === 'код');
    expect(code?.marks?.map((mark) => mark.type)).toEqual(['code']);

    expect(nodes.map((node) => node.text).join('')).toBe('жирный и курсив и код');
  });

  it('headers: H1–H6 и цитата с вложенным абзацем', () => {
    const { doc } = convert(fixture('headers').payload);
    const blocks = doc.content ?? [];

    expect(blocks.slice(0, 6).map((node) => node.attrs?.level)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(blocks.slice(0, 6).every((node) => node.type === 'heading')).toBe(true);

    const quote = blocks[6];
    expect(quote?.type).toBe('blockquote');
    expect(quote?.content?.[0]?.type).toBe('paragraph');
    expect(contentText(quote ?? {})).toBe('цитата');
  });

  it('lists: вложенность восстанавливается по depth, ordered и bullet не смешиваются', () => {
    const { doc } = convert(fixture('lists').payload);
    const [bullet, ordered] = doc.content ?? [];

    expect(bullet?.type).toBe('bulletList');
    expect(bullet?.content).toHaveLength(2);
    // Текст первого пункта — в его первом абзаце, а не во всём поддереве.
    expect(bullet?.content?.[0]?.content?.[0]?.content?.[0]?.text).toBe('маркер один');
    expect(bullet?.content?.[0]?.content?.[1]?.type).toBe('bulletList');
    expect(bullet?.content?.[0]?.content?.[1]?.content?.[0]?.type).toBe('listItem');

    expect(ordered?.type).toBe('orderedList');
    expect(ordered?.content).toHaveLength(2);
  });

  it('code: codeBlock сохраняет переводы строк, пустые блоки остаются пустыми', () => {
    const { doc } = convert(fixture('code').payload);
    const [empty, code, emptyCode] = doc.content ?? [];

    expect(empty).toEqual({ type: 'paragraph' });
    expect(code?.type).toBe('codeBlock');
    expect(contentText(code ?? {})).toBe('строка 1\nстрока 2');
    expect(emptyCode).toEqual({ type: 'codeBlock' });
  });

  it('edge: atomic и неизвестный блок становятся абзацами, текст не теряется', () => {
    const { doc, unsupported } = convert(fixture('edge').payload);

    expect(doc.content?.[0]).toEqual({ type: 'paragraph' });
    expect(doc.content?.[1]?.type).toBe('paragraph');
    expect(doc.content?.[2]?.type).toBe('paragraph');
    expect(unsupported).toEqual([
      'atomic-block',
      'entity-range',
      'unknown-block-type:text-align-center',
    ]);
  });
});

describe('draftRawToTipTap — сохранность текста', () => {
  it('не схлопывает пробелы и не меняет регистр', () => {
    const raw = DraftRawSchema.parse({
      blocks: [
        { key: 'a', text: '  два пробела в начале', type: 'unstyled', depth: 0 },
        { key: 'b', text: 'ХВОСТ  ', type: 'unstyled', depth: 0 },
      ],
      entityMap: {},
    });

    const result = draftRawToTipTap(raw);

    expect(result.plaintext).toBe(draftPlaintext(raw));
    expect(result.plaintext).toBe('  два пробела в начале\nХВОСТ  ');
  });

  it('пустой документ даёт пустой plaintext и один пустой абзац', () => {
    const result = draftRawToTipTap({ blocks: [], entityMap: {} });

    expect(result.plaintext).toBe('');
    expect(result.doc).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] });
  });
});
