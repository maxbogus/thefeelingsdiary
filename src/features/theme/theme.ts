import type { IDBPDatabase } from 'idb';
import { z } from 'zod';
import { getMeta, META_KEYS, setMeta, type TfdDatabase } from '@/storage/db';

/**
 * Тема оформления (diploma-2020:R50,R52,R53).
 *
 * Светлая палитра из `global.css` — контракт (типографика/цвета исходного
 * сайта, `check-styles.mjs`), поэтому дефолт — `light`. Тёмная тема — опт-ин:
 * переопределяет только `--color-*` под `:root[data-theme='dark']` (`app.css`),
 * не трогая `--type-*`/`--size-*`. Хранится в `meta.theme`, переживает
 * перезапуск; применяется к документу через `data-theme` на `<html>`.
 */
export const ThemeSchema = z.enum(['light', 'dark']);
export type Theme = z.infer<typeof ThemeSchema>;

/** Светлая тема — палитра исходного сайта, поэтому по умолчанию. */
export const DEFAULT_THEME: Theme = 'light';

/** Guard для границы чтения из IndexedDB. */
export function isTheme(value: unknown): value is Theme {
  return ThemeSchema.safeParse(value).success;
}

/** Читает тему; отсутствие/порча → светлая. */
export async function loadTheme(db: IDBPDatabase<TfdDatabase>): Promise<Theme> {
  const stored = await getMeta<unknown>(db, META_KEYS.theme);
  return isTheme(stored) ? stored : DEFAULT_THEME;
}

/** Валидирует и сохраняет тему (бросает на невалидной — это баг вызывающего). */
export async function saveTheme(db: IDBPDatabase<TfdDatabase>, theme: Theme): Promise<void> {
  await setMeta(db, META_KEYS.theme, ThemeSchema.parse(theme));
}

/**
 * Применяет тему к документу: `data-theme` на `<html>` включает
 * `:root[data-theme='dark']`-оверрайды из `app.css`. Безопасно в jsdom/SSR.
 */
export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
}
