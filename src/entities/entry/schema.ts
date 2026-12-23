import { z } from 'zod';
import { RawTagSchema } from '@/entities/tag/schema';

/**
 * Модель записи дневника (SPEC §3).
 *
 * Типы выводятся из zod-схем — как в остальных репозиториях владельца
 * (`schemas/*.schema.ts` + `z.infer` + `isX()`), см. ADR-004 «Решение 5».
 * Схема применяется на границах: чтение `localStorage`, чтение из IndexedDB,
 * импорт JSON. Внутри приложения используются обычные типы.
 */

/** Настроение. `null` — пользователь ещё не выбрал (US-3). */
export const MoodSchema = z.enum(['good', 'normal', 'terrible']);
export type Mood = z.infer<typeof MoodSchema>;

/** Узел документа TipTap. Структурно совместим с JSONContent из `@tiptap/core`. */
export interface TipTapMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface TipTapNode {
  type?: string;
  attrs?: Record<string, unknown>;
  content?: TipTapNode[];
  text?: string;
  marks?: TipTapMark[];
}

/** Корневой документ редактора: всегда `type: 'doc'`. */
export interface TipTapDoc extends TipTapNode {
  type: 'doc';
}

/**
 * `attrs: null` встречается в чужих документах — нормализуем в отсутствие поля.
 * Схемы объявлены через `as z.ZodType<…>`: `exactOptionalPropertyTypes` не даёт
 * напрямую сопоставить вывод zod (`… | undefined`) с optional-полями TipTap.
 */
const AttrsSchema = z
  .record(z.string(), z.unknown())
  .nullish()
  .transform((value) => value ?? undefined);

const TipTapMarkSchema = z.object({
  type: z.string().min(1),
  attrs: AttrsSchema,
}) as z.ZodType<TipTapMark>;

// Рекурсивная схема: документ произвольной вложенности (списки, цитаты).
const TipTapNodeSchema = z.lazy(() =>
  z.object({
    type: z.string().min(1).optional(),
    attrs: AttrsSchema,
    content: z.array(TipTapNodeSchema).optional(),
    text: z.string().optional(),
    marks: z.array(TipTapMarkSchema).optional(),
  }),
) as z.ZodType<TipTapNode>;

export const TipTapDocSchema = z.lazy(() =>
  z.object({
    type: z.literal('doc'),
    attrs: AttrsSchema,
    content: z.array(TipTapNodeSchema).optional(),
    text: z.string().optional(),
    marks: z.array(TipTapMarkSchema).optional(),
  }),
) as z.ZodType<TipTapDoc>;

/** Кэш ML-анализа по версии текста (TFD-2.4). */
export const AnalysisSchema = z.object({
  textHash: z.string().min(1),
  source: z.enum(['rules', 'model']),
  mood: MoodSchema.nullable(),
  confidence: z.number().min(0).max(1),
  provenance: z.object({
    model: z.string().optional(),
    revision: z.string().optional(),
    dtype: z.string().optional(),
    device: z.enum(['webgpu', 'wasm']).optional(),
    truncated: z.boolean().optional(),
  }),
  createdAt: z.string().min(1),
  /**
   * Сырые теги-кандидаты из тела (Фаза 3, ADR-008): кэш до матчинга.
   * Меняется словарь — перематчиваем это через O(1) `Map.get`, без пересчёта.
   */
  rawTags: z.array(RawTagSchema).optional(),
});
export type Analysis = z.infer<typeof AnalysisSchema>;

/** Запись дневника. `id` — uuid v4; старый числовой id живёт в `legacyId`. */
export const EntrySchema = z.object({
  id: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  title: z.string(),
  mood: MoodSchema.nullable(),
  doc: TipTapDocSchema,
  text: z.string(),
  /**
   * Ссылки на внешние ресурсы (фото, аудио, статья). URL, без бинарных
   * вложений — не тянет за собой схему/квоту/экспорт файлов (diploma-2020:R1).
   */
  links: z.array(z.url()).optional(),
  /**
   * Ключи тегов записи (нормализованные `normalizeTag`, см. Tag в
   * entities/tag/schema.ts). Связь запись↔тег — массив ключей (ADR-008);
   * «люди/ситуации/цели» — это необязательный `kind` тега, а не отдельные поля.
   */
  tags: z.array(z.string().trim().min(1)).optional(),
  legacyId: z.number().int().optional(),
  legacyCreated: z.string().optional(),
  analysis: AnalysisSchema.optional(),
});
export type Entry = z.infer<typeof EntrySchema>;

/** Guard для границ (IndexedDB, импорт JSON): проверка без исключений. */
export function isEntry(value: unknown): value is Entry {
  return EntrySchema.safeParse(value).success;
}

/** Пустой документ — то же, что создаёт TipTap для новой записи. */
export function emptyDoc(): TipTapDoc {
  return { type: 'doc', content: [{ type: 'paragraph' }] };
}

/**
 * Плоский текст документа — источник для `Entry.text` (поиск, ML, статистика).
 *
 * Повторяет семантику DraftJS `getPlainText()` старого сайта: текст каждого
 * листового блока (параграф, заголовок, элемент списка, codeBlock) склеивается
 * через `\n`. Контейнеры (blockquote, списки) рекурсивно разворачиваются.
 */
export function docToPlaintext(doc: TipTapDoc): string {
  const blocks: string[] = [];
  collectBlocks(doc, blocks);
  return blocks.join('\n');
}

function collectBlocks(node: TipTapNode, out: string[]): void {
  if (node.text !== undefined) return;

  const children = node.content ?? [];
  const hasNestedBlocks = children.some(
    (child) => child.text === undefined && child.type !== 'text',
  );

  if (!hasNestedBlocks) {
    out.push(inlineText(node));
    return;
  }

  for (const child of children) {
    if (child.text === undefined && child.type === 'text') continue;
    collectBlocks(child, out);
  }
}

function inlineText(node: TipTapNode): string {
  const parts: string[] = [];
  for (const child of node.content ?? []) {
    if (child.text !== undefined) {
      parts.push(child.text);
      continue;
    }
    parts.push(inlineText(child));
  }
  return parts.join('');
}
