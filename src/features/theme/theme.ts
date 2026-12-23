import type { IDBPDatabase } from 'idb';
import { z } from 'zod';
import { getMeta, META_KEYS, setMeta, type TfdDatabase } from '@/storage/db';

/**
 * Тема оформления (diploma-2020:R50,R52,R53).
 *
 * Светлая палитра из `global.css` — контракт (типографика/цвета исходного
 * сайта, `check-styles.mjs`), поэтому дефолт — `light`. Тёмная тема — опт-ин:
 * переопределяет только `--color-*` под `:root[data-theme='dark']` (`app.css`),
 * не трогая `--type-*`/`--size-*`. Третья опция — `system`: тема следует
 * настройке устройства (`prefers-color-scheme`), а в `data-theme` всегда
 * попадает уже разрешённое значение (`light`/`dark`), поэтому CSS-оверрайды
 * не меняются. Хранится в `meta.theme`, переживает перезапуск; применяется к
 * документу через `data-theme` на `<html>`.
 */
export const ThemeSchema = z.enum(['light', 'dark', 'system']);
export type Theme = z.infer<typeof ThemeSchema>;
/** Пользовательский выбор темы, который хранится в `meta.theme`. */
export type ThemePreference = Theme;
/** Конкретная тема, реально применяемая к документу (`data-theme`). */
export type ResolvedTheme = 'light' | 'dark';

/** Светлая тема — палитра исходного сайта, поэтому по умолчанию. */
export const DEFAULT_THEME: ThemePreference = 'light';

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

/** Системная преференция тёмной темы; `false`, если matchMedia недоступен (jsdom/SSR). */
export function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/**
 * Резолвит пользовательский выбор в конкретную тему для `<html data-theme>`.
 * `system` следует `prefers-color-scheme`; `light`/`dark` — как есть.
 */
export function resolveTheme(
  preference: ThemePreference,
  prefersDark: boolean = systemPrefersDark(),
): ResolvedTheme {
  if (preference === 'system') return prefersDark ? 'dark' : 'light';
  return preference;
}

/**
 * Применяет тему к документу: `data-theme` на `<html>` включает
 * `:root[data-theme='dark']`-оверрайды из `app.css`. `system` предварительно
 * резолвится через `prefersDark`. Безопасно в jsdom/SSR.
 */
export function applyTheme(
  preference: ThemePreference,
  prefersDark: boolean = systemPrefersDark(),
): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = resolveTheme(preference, prefersDark);
}

/**
 * Подписка на смену системной темы (`prefers-color-scheme`). Возвращает
 * функцию отписки; в окружении без `matchMedia` — безоперационная отписка.
 */
export function watchSystemTheme(onChange: (prefersDark: boolean) => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => undefined;
  }
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const handleChange = (event: MediaQueryListEvent): void => {
    onChange(event.matches);
  };
  media.addEventListener('change', handleChange);
  return () => {
    media.removeEventListener('change', handleChange);
  };
}
