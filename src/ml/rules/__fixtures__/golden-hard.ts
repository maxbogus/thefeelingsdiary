import type { Mood } from '@/entities/entry/schema';

/**
 * Хард-кейсы T0 (golden rules) — регрессионный эталон (TFD-1.11).
 *
 * Тексты нейтральные, размечены вручную. Покрывают то, что не ловит простой
 * лексикон: отрицание («не плохо»), супплетивы («хуже/лучше»), интенсификаторы,
 * словоизменительные формы («прекрасное», «счастливые» — через стеммер),
 * идиомы и нейтральные маркеры. Гейт — accuracy ≥ 0.90 (golden-hard.test.ts).
 *
 * Два известных промаха (допустимы, зафиксированы): «Уставшая» (причастие —
 * стеммер не сводит к «устал») и «Более-менее» (дефисный токен).
 */
export interface GoldenCase {
  readonly text: string;
  readonly mood: Mood;
}

export const GOLDEN_HARD: readonly GoldenCase[] = [
  // good: отрицание, супплетивы, формы, эмодзи-лексикон
  { text: 'Мне не плохо', mood: 'good' },
  { text: 'Лучше всех', mood: 'good' },
  { text: 'Обожаю этот день', mood: 'good' },
  { text: 'Так здорово', mood: 'good' },
  { text: 'В восторге', mood: 'good' },
  { text: 'Очень рад', mood: 'good' },
  { text: 'Прекрасное утро', mood: 'good' },
  { text: 'Счастливые моменты', mood: 'good' },
  // terrible: супплетивы, формы, CAPS, intensifiers
  { text: 'Хуже некуда', mood: 'terrible' },
  { text: 'Невыносимо', mood: 'terrible' },
  { text: 'Так плохо', mood: 'terrible' },
  { text: 'Ненавижу это', mood: 'terrible' },
  { text: 'Очень грустно', mood: 'terrible' },
  { text: 'Уставшая', mood: 'terrible' },
  { text: 'Тошно', mood: 'terrible' },
  { text: 'УЖАС', mood: 'terrible' },
  // normal: нейтральные маркеры и идиомы
  { text: 'Наверное норм', mood: 'normal' },
  { text: 'Ни рыба ни мясо', mood: 'normal' },
  { text: 'Пойдёт', mood: 'normal' },
  { text: 'Более-менее', mood: 'normal' },
  { text: 'Обычно', mood: 'normal' },
  { text: 'Норм в целом', mood: 'normal' },
  { text: 'Да как обычно', mood: 'normal' },
  { text: 'Всё нормально', mood: 'normal' },
  // доп. слова (qwen3-сгенерированный лексикон): прилагательные/фразы
  { text: 'Мрачное утро', mood: 'terrible' },
  { text: 'Унылый серый день', mood: 'terrible' },
  { text: 'Я в панике', mood: 'terrible' },
  { text: 'Совсем надоело', mood: 'terrible' },
  { text: 'Благодарен за этот день', mood: 'good' },
  { text: 'Восторженный вид', mood: 'good' },
];
