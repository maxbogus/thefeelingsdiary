import type { Mood } from '@/entities/entry/schema';

/**
 * Настроения и их подписи. Цвета — из токенов (`global.css`), совпадают с
 * исходным сайтом: green #A3D84D / yellow #E9C056 / red #F66C63.
 */
export const MOODS: readonly { mood: Mood; label: string }[] = [
  { mood: 'good', label: 'Хорошо' },
  { mood: 'normal', label: 'Нормально' },
  { mood: 'terrible', label: 'Плохо' },
];

export const MOOD_LABELS: Readonly<Record<Mood, string>> = {
  good: 'Хорошо',
  normal: 'Нормально',
  terrible: 'Плохо',
};
