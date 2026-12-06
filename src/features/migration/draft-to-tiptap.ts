import {
  docToPlaintext,
  type TipTapDoc,
  type TipTapMark,
  type TipTapNode,
} from '@/entities/entry/schema';
import type { DraftBlock, DraftRaw } from '@/features/migration/legacy.schema';

/**
 * `RawDraftContentState → TipTap JSON` (SPEC §4, TFD-1.4).
 *
 * Конвертер не «додумывает» данные: всё, что не имеет прямого соответствия
 * (`atomic`, `entityMap`, неизвестные типы блоков и инлайн-стили), попадает в
 * `unsupported`, а текст записи сохраняется. Побайтовую сверку plaintext делает
 * вызывающий код — здесь важно не изменить ни одного символа.
 */

/** Инлайн-стили Draft.js → marks TipTap (StarterKit умеет все пять). */
const INLINE_STYLES: Readonly<Record<string, string>> = {
  BOLD: 'bold',
  ITALIC: 'italic',
  UNDERLINE: 'underline',
  CODE: 'code',
  STRIKETHROUGH: 'strike',
};

const HEADING_BLOCKS: Readonly<Record<string, number>> = {
  'header-one': 1,
  'header-two': 2,
  'header-three': 3,
  'header-four': 4,
  'header-five': 5,
  'header-six': 6,
};

type ListKind = 'bulletList' | 'orderedList';

export interface ConversionResult {
  readonly doc: TipTapDoc;
  /** Plaintext итогового документа — сравнивается с `draftPlaintext(raw)`. */
  readonly plaintext: string;
  /** Пометки о неподдержанном: показываются пользователю в dry-run. */
  readonly unsupported: readonly string[];
}

/** Текст старого документа так, как его отдавал DraftJS `getPlainText()`. */
export function draftPlaintext(raw: DraftRaw): string {
  return raw.blocks.map((block) => block.text).join('\n');
}

export function draftRawToTipTap(raw: DraftRaw): ConversionResult {
  const unsupported: string[] = [];
  const content: TipTapNode[] = [];

  let index = 0;
  while (index < raw.blocks.length) {
    const block = raw.blocks[index];
    if (block === undefined) break;

    if (isListItem(block.type)) {
      const list = buildList(
        raw.blocks,
        index,
        listKindOf(block.type),
        block.depth ?? 0,
        unsupported,
      );
      content.push(list.node);
      index = list.next;
      continue;
    }

    content.push(convertBlock(block, unsupported));
    index += 1;
  }

  const doc: TipTapDoc =
    content.length === 0
      ? { type: 'doc', content: [{ type: 'paragraph' }] }
      : { type: 'doc', content };

  return { doc, plaintext: docToPlaintext(doc), unsupported };
}

function isListItem(type: string): boolean {
  return type === 'unordered-list-item' || type === 'ordered-list-item';
}

function listKindOf(type: string): ListKind {
  return type === 'ordered-list-item' ? 'orderedList' : 'bulletList';
}

function convertBlock(block: DraftBlock, unsupported: string[]): TipTapNode {
  const level = HEADING_BLOCKS[block.type];
  if (level !== undefined) {
    const content = inlineNodes(block, unsupported);
    return content.length === 0
      ? { type: 'heading', attrs: { level } }
      : { type: 'heading', attrs: { level }, content };
  }

  switch (block.type) {
    case 'unstyled':
      return paragraphNode(block, unsupported);
    case 'blockquote':
      return { type: 'blockquote', content: [paragraphNode(block, unsupported)] };
    case 'code-block':
      return block.text === ''
        ? { type: 'codeBlock' }
        : { type: 'codeBlock', content: [{ type: 'text', text: block.text }] };
    case 'atomic':
      unsupported.push('atomic-block');
      return paragraphNode(block, unsupported);
    default:
      unsupported.push(`unknown-block-type:${block.type}`);
      return paragraphNode(block, unsupported);
  }
}

function paragraphNode(block: DraftBlock, unsupported: string[]): TipTapNode {
  const content = inlineNodes(block, unsupported);
  return content.length === 0 ? { type: 'paragraph' } : { type: 'paragraph', content };
}

/** Режет текст блока по границам инлайн-стилей, не меняя ни одного символа. */
function inlineNodes(block: DraftBlock, unsupported: string[]): TipTapNode[] {
  if (block.entityRanges !== undefined && block.entityRanges.length > 0) {
    unsupported.push('entity-range');
  }

  const text = block.text;
  if (text === '') return [];

  const ranges = (block.inlineStyleRanges ?? []).filter((range) => {
    if (INLINE_STYLES[range.style] !== undefined) return true;
    unsupported.push(`unknown-inline-style:${range.style}`);
    return false;
  });

  if (ranges.length === 0) return [{ type: 'text', text }];

  const boundaries = new Set<number>([0, text.length]);
  for (const range of ranges) {
    boundaries.add(clamp(range.offset, text.length));
    boundaries.add(clamp(range.offset + range.length, text.length));
  }

  const positions = [...boundaries].sort((left, right) => left - right);
  const nodes: TipTapNode[] = [];

  for (let index = 0; index < positions.length - 1; index += 1) {
    const start = positions[index];
    const end = positions[index + 1];
    if (start === undefined || end === undefined || end <= start) continue;

    const marks = marksFor(ranges, start, end);
    const chunk = text.slice(start, end);
    nodes.push(
      marks.length === 0 ? { type: 'text', text: chunk } : { type: 'text', text: chunk, marks },
    );
  }

  return nodes;
}

function marksFor(
  ranges: readonly { offset: number; length: number; style: string }[],
  start: number,
  end: number,
): TipTapMark[] {
  const names = new Set<string>();
  for (const range of ranges) {
    if (range.offset <= start && range.offset + range.length >= end) {
      const name = INLINE_STYLES[range.style];
      if (name !== undefined) names.add(name);
    }
  }
  return [...names].map((type) => ({ type }));
}

function clamp(value: number, max: number): number {
  if (value < 0) return 0;
  return value > max ? max : value;
}

/**
 * Собирает список по `depth`: элементы одного уровня — в один список, более
 * глубокие вкладываются в предыдущий элемент. Draft.js отдаёт плоский массив,
 * поэтому вложенность восстанавливается здесь.
 */
function buildList(
  blocks: readonly DraftBlock[],
  start: number,
  kind: ListKind,
  depth: number,
  unsupported: string[],
): { node: TipTapNode; next: number } {
  const items: TipTapNode[] = [];
  let index = start;

  while (index < blocks.length) {
    const block = blocks[index];
    if (block === undefined) break;
    if (!isListItem(block.type) || listKindOf(block.type) !== kind) break;

    const blockDepth = block.depth ?? 0;
    if (blockDepth < depth) break;

    if (blockDepth > depth) {
      const nested = buildList(blocks, index, kind, blockDepth, unsupported);
      const last = items[items.length - 1];
      if (last === undefined) {
        // Битые данные: вложенный элемент без родителя — поднимаем наверх,
        // чтобы не потерять текст.
        items.push(nested.node);
      } else {
        last.content = [...(last.content ?? []), nested.node];
      }
      index = nested.next;
      continue;
    }

    items.push({ type: 'listItem', content: [paragraphNode(block, unsupported)] });
    index += 1;
  }

  return { node: { type: kind, content: items }, next: index };
}
