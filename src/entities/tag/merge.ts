/**
 * Заменяет ключ `fromKey` на `toKey` в списке тегов записи (Фаза 5, ADR-008),
 * сохраняя порядок и убирая дубли (если запись содержала оба тега).
 */
export function mergeTagKeys(keys: readonly string[], fromKey: string, toKey: string): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    const resolved = key === fromKey ? toKey : key;
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    result.push(resolved);
  }
  return result;
}
