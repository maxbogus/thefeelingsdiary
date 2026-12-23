/**
 * Алиасы слияния тегов (Фаза 5, ADR-008): `sourceKey → targetKey`.
 *
 * Ручной мерж «Маша → Мария» переносит записи на целевой ключ и запоминает
 * старый ключ как алиас, чтобы ручной ввод/`#Маша` в теле резолвились в
 * канонический тег, а не создавали дубль.
 */
export type TagAliases = Readonly<Record<string, string>>;

/** Разворачивает цепочку алиасов до терминального ключа (с защитой от цикла). */
export function resolveTagKey(key: string, aliases: TagAliases): string {
  let current = key;
  const seen = new Set<string>();
  while (!seen.has(current)) {
    const next = aliases[current];
    if (typeof next !== 'string') break;
    seen.add(current);
    current = next;
  }
  return current;
}

/**
 * Добавляет алиас `from → to`, перенацеливая существующие алиасы, которые
 * указывали на `from` (чтобы не оставлять цепочку на удалённый ключ).
 */
export function addAlias(aliases: TagAliases, from: string, to: string): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [key, target] of Object.entries(aliases)) {
    next[key] = target === from ? to : target;
  }
  next[from] = to;
  return next;
}
