import { normalizeTag } from '@/entities/tag/normalize';
import type { RawTag, Tag, TagKind } from '@/entities/tag/schema';

/**
 * Извлечение сырых тегов из текста (Фаза 3, ADR-008) — правила, без весов и
 * сети. Заменяет «LLM/NER» из редизайн-документа на детерминированный слой в
 * духе T0: явные ASCII-префиксы в теле + совпадения словаря пользователя.
 * Grounding гарантирован: `raw` — реальный срез текста `text.slice(start,end)`.
 */

/** Явный тег: начало/граница, префикс `#`/`>` и слово (буквы/цифры/`_`/`-`). */
const PREFIX_PATTERN = /(^|[\s(«"'.,;:!?])([#>])([A-Za-zА-Яа-яЁё0-9][A-Za-zА-Яа-яЁё0-9_-]*)/g;
const PREFIX_KIND: Readonly<Record<string, TagKind>> = { '#': 'person', '>': 'goal' };

/**
 * Явные теги-префиксы в теле: `#слово` → person, `>слово` → goal (ASCII,
 * набирается с клавиатуры, ADR-008). Префикс стрипается из `raw`.
 */
export function extractRawTags(text: string): RawTag[] {
  const result: RawTag[] = [];
  for (const match of text.matchAll(PREFIX_PATTERN)) {
    const boundary = match[1] ?? '';
    const prefix = match[2] ?? '';
    const word = match[3] ?? '';
    const kind = PREFIX_KIND[prefix];
    if (kind === undefined || word === '') continue;
    const start = match.index + boundary.length + prefix.length;
    result.push({ raw: word, start, end: start + word.length, kind });
  }
  return result;
}

/** Сворачивает регистр и «ё»→«е»; длина строки сохраняется (для спанов). */
function fold(text: string): string {
  return text.toLowerCase().replaceAll('ё', 'е');
}

function isWordChar(char: string | undefined): boolean {
  return char !== undefined && /[0-9a-zа-я]/.test(char);
}

/**
 * Находит вхождения известных тегов словаря в теле: по `display` (регистр и
 * ё/е игнорируются), с границами слова. Это «инъекция словаря пользователя»:
 * знает про «Аня»/«Маша», без NER.
 */
export function scanDictionary(text: string, dictionary: readonly Tag[]): RawTag[] {
  const haystack = fold(text);
  const result: RawTag[] = [];
  for (const tag of dictionary) {
    const needle = fold(tag.display).trim();
    if (needle === '') continue;
    let from = 0;
    let index = haystack.indexOf(needle, from);
    while (index !== -1) {
      const end = index + needle.length;
      const before = index > 0 ? haystack[index - 1] : undefined;
      const after = end < haystack.length ? haystack[end] : undefined;
      if (!isWordChar(before) && !isWordChar(after)) {
        result.push({ raw: text.slice(index, end), start: index, end, kind: tag.kind });
      }
      from = end;
      index = haystack.indexOf(needle, from);
    }
  }
  return result;
}

/**
 * Объединяет явные префиксы и совпадения словаря. Дедуп по ключу
 * (`normalizeTag(raw)`, оставляем первое вхождение), порядок по позиции в тексте.
 */
export function collectRawTags(text: string, dictionary: readonly Tag[] = []): RawTag[] {
  const combined = [...extractRawTags(text), ...scanDictionary(text, dictionary)].sort(
    (left, right) => left.start - right.start,
  );
  const seen = new Set<string>();
  const result: RawTag[] = [];
  for (const raw of combined) {
    const key = normalizeTag(raw.raw);
    if (key === '' || seen.has(key)) continue;
    seen.add(key);
    result.push(raw);
  }
  return result;
}
