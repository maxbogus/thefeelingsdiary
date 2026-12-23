import { resolveTagKey, type TagAliases } from '@/entities/tag/aliases';
import { normalizeTag } from '@/entities/tag/normalize';
import type { RawTag, Tag, TagKind } from '@/entities/tag/schema';

/**
 * Кандидат-призрак тега (Фаза 3–4, ADR-008): сырой тег уже сопоставлен со
 * словарём, но ещё не применён к записи (применение — кликом, Фаза 4).
 */
export interface GhostTag {
  readonly raw: string;
  /** `normalizeTag(raw)` — ключ тега. */
  readonly key: string;
  /** Канонический display из словаря или `raw`, если тег новый. */
  readonly display: string;
  readonly kind: TagKind | null;
  /** `true` — такого тега в словаре нет (будет создан при подтверждении). */
  readonly isNew: boolean;
  readonly start: number;
  readonly end: number;
}

/**
 * Матчит сырые теги со словарём за O(1) на тег: `Map.get(normalizeTag(raw))`.
 *
 * Известный тег → канонический `display`/`kind`, `isNew: false`; неизвестный →
 * `display = raw`, `kind` из rawTag, `isNew: true`. Дедуп по ключу.
 */
export function matchGhostTags(
  rawTags: readonly RawTag[],
  dictionary: readonly Tag[],
  aliases: TagAliases = {},
): GhostTag[] {
  const index = new Map(dictionary.map((tag) => [tag.key, tag]));
  const seen = new Set<string>();
  const result: GhostTag[] = [];
  for (const raw of rawTags) {
    const rawKey = normalizeTag(raw.raw);
    if (rawKey === '') continue;
    const key = resolveTagKey(rawKey, aliases);
    if (seen.has(key)) continue;
    seen.add(key);
    const known = index.get(key);
    result.push({
      raw: raw.raw,
      key,
      display: known?.display ?? raw.raw,
      kind: known?.kind ?? raw.kind,
      isNew: known === undefined,
      start: raw.start,
      end: raw.end,
    });
  }
  return result;
}
