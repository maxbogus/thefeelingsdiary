import type { Mood } from '@/entities/entry/schema';

/**
 * Настроение старого дневника → `Mood` (SPEC §4, ADR-004).
 *
 * В `localStorage` лежит enum темы (`red`/`green`/`yellow`), но встречаются
 * алиасы из более поздних сборок (`Good`/`Terrible`/`Normal`) и hex-значения.
 * Терпимость нужна, чтобы не потерять запись из-за одной неизвестной строки,
 * но «угадывать» нельзя: непонятное значение уходит в отчёт.
 */
export type MoodMapping =
  | { readonly kind: 'mapped'; readonly mood: Mood }
  | { readonly kind: 'empty' }
  | { readonly kind: 'unknown'; readonly raw: string };

const COLOR_TO_MOOD: Readonly<Record<string, Mood>> = {
  green: 'good',
  yellow: 'normal',
  red: 'terrible',
  good: 'good',
  normal: 'normal',
  terrible: 'terrible',
  '#a3d84d': 'good',
  '#e9c056': 'normal',
  '#f66c63': 'terrible',
};

export function moodFromLegacyColor(color: string | null | undefined): MoodMapping {
  if (color === null || color === undefined || color.trim() === '') return { kind: 'empty' };

  const mood = COLOR_TO_MOOD[color.trim().toLowerCase()];
  if (mood === undefined) return { kind: 'unknown', raw: color };

  return { kind: 'mapped', mood };
}
