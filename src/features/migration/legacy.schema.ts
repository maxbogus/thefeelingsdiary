import { z } from 'zod';

/**
 * Схемы старого дневника (`localStorage["entries"]`), восстановленные по бандлу
 * `main.29b9ecaa.js` — см. ADR-004 и SPEC §4.
 *
 * Особенности формата:
 *  - `content` — СТРОКА с JSON внутри (`JSON.stringify(convertToRaw(...))`);
 *  - `created` — `(new Date).toString()`, хвост локализован;
 *  - `id` — число, переиспользуется (`id = entry?.id ?? entries.length`);
 *  - `color` — `red` / `green` / `yellow`, но встречаются алиасы и `null`.
 *
 * Поэтому `id` и `color` объявлены терпимо, а нормализация и отчёт о
 * «непонятном» — в `legacy-mood.ts` и `migrate.ts`.
 */

export const DraftInlineStyleRangeSchema = z.object({
  offset: z.number().int().nonnegative(),
  length: z.number().int().nonnegative(),
  style: z.string().min(1),
});
export type DraftInlineStyleRange = z.infer<typeof DraftInlineStyleRangeSchema>;

export const DraftEntityRangeSchema = z.object({
  offset: z.number().int().nonnegative(),
  length: z.number().int().nonnegative(),
  key: z.number().int().nonnegative(),
});

export const DraftBlockSchema = z.object({
  key: z.string().optional(),
  text: z.string(),
  type: z.string().min(1),
  depth: z.number().int().nonnegative().optional(),
  inlineStyleRanges: z.array(DraftInlineStyleRangeSchema).optional(),
  entityRanges: z.array(DraftEntityRangeSchema).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
});
export type DraftBlock = z.infer<typeof DraftBlockSchema>;

/** `RawDraftContentState` в том виде, в котором он лежит в строке `content`. */
export const DraftRawSchema = z.object({
  blocks: z.array(DraftBlockSchema),
  entityMap: z.record(z.string(), z.unknown()).optional(),
});
export type DraftRaw = z.infer<typeof DraftRawSchema>;

export const LegacyEntrySchema = z.object({
  id: z.union([z.number(), z.string()]).optional(),
  color: z.string().nullish(),
  content: z.string(),
  created: z.string().min(1),
  title: z.string().optional(),
});
export type LegacyEntry = z.infer<typeof LegacyEntrySchema>;

export const LegacyEntriesSchema = z.array(LegacyEntrySchema);

/**
 * Принимает и массив, и обёртку `{ entries: [...] }` — старый сайт всегда писал
 * массив, но файл, сохранённый вручную, может прийти в обёртке.
 */
export const LegacyPayloadSchema = z.union([
  LegacyEntriesSchema,
  z.object({ entries: LegacyEntriesSchema }).transform((payload) => payload.entries),
]);
