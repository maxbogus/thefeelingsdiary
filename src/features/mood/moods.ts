import type { Mood } from '@/entities/entry/schema';
import { t } from '@/i18n';

/**
 * Настроения и их подписи. Цвета — из токенов (`global.css`), совпадают с
 * исходным сайтом: green #A3D84D / yellow #E9C056 / red #F66C63.
 */
export const MOODS: readonly Mood[] = ['good', 'normal', 'terrible'];

const MOOD_KEYS: Readonly<Record<Mood, 'mood.good' | 'mood.normal' | 'mood.terrible'>> = {
  good: 'mood.good',
  normal: 'mood.normal',
  terrible: 'mood.terrible',
};

/** Подпись настроения по текущей локали. */
export function moodLabel(mood: Mood): string {
  return t(MOOD_KEYS[mood]);
}
