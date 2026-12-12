import type { Mood } from '@/entities/entry/schema';
import {
  INTENSIFIERS_RU,
  NEGATORS_RU,
  NEGATIVE_EMOJI,
  NEGATIVE_RU,
  NEUTRAL_RU,
  POSITIVE_EMOJI,
  POSITIVE_RU,
  SHORT_TEXT_RU,
  SLANG_RU,
  UNCERTAINTY_RU,
} from '@/ml/rules/lexicon';
import { stemRu } from '@/ml/rules/stem-ru';

/**
 * Детерминированный оценщик настроения T0 (TFD-1.11).
 *
 * Формула — `docs/ADR-002-compute-ladder.md` §T0:
 * `net = Σpos·1.0 − Σneg·1.2 + интенсификаторы + эмодзи + «!» − CAPS`,
 * `score = tanh(net / (1 + log1p(words)))`, `prior = mean(последние 3)·0.15`,
 * `total = clamp(score + prior)`, `mood` по порогам θ_hi/θ_lo. Плюс short-text
 * (точное совпадение приоритетно) и гистерезис у границы.
 */

export interface T0Thresholds {
  readonly hi: number;
  readonly lo: number;
}

/** Пороги по умолчанию (настраиваются на экране калибровки). */
export const DEFAULT_THRESHOLDS: T0Thresholds = { hi: 0.12, lo: -0.12 };

export interface T0Options {
  /** Оценки последних записей — для prior-сглаживания (берутся 3 последние). */
  readonly priorScores?: readonly number[];
  readonly thresholds?: T0Thresholds;
  /** Прошлое настроение — для гистерезиса у границы. */
  readonly previousMood?: Mood | null;
}

export interface T0Result {
  /** `null` — подсказки нет (мало текста и нет лексиконного попадания). */
  readonly mood: Mood | null;
  /** Итоговый total в [−1, 1]. */
  readonly score: number;
  readonly confidence: number;
  readonly source: 'rules';
  readonly matched: 'short-text' | 'formula' | 'none';
}

const POSITIVE_SET: ReadonlySet<string> = new Set(POSITIVE_RU.filter((m) => !m.includes(' ')));
const NEGATIVE_SET: ReadonlySet<string> = new Set(NEGATIVE_RU.filter((m) => !m.includes(' ')));
const POSITIVE_PHRASES: readonly string[] = POSITIVE_RU.filter((m) => m.includes(' '));
const NEGATIVE_PHRASES: readonly string[] = NEGATIVE_RU.filter((m) => m.includes(' '));
// Стемы лексикона: ловят словоизменительные формы («прекрасное» → «прекрасн»).
const POSITIVE_STEMS: ReadonlySet<string> = new Set(
  POSITIVE_RU.filter((m) => !m.includes(' ')).map((m) => stemRu(m)),
);
const NEGATIVE_STEMS: ReadonlySet<string> = new Set(
  NEGATIVE_RU.filter((m) => !m.includes(' ')).map((m) => stemRu(m)),
);
// Нейтральные маркеры по основе: дают «подсказку normal» даже на 2 токенах.
const NEUTRAL_SET: ReadonlySet<string> = new Set(NEUTRAL_RU.map((m) => stemRu(m)));

/** Нижний регистр, ё→е — единая норма для сопоставления. */
export function normalizeText(text: string): string {
  return text.toLowerCase().replaceAll('ё', 'е').trim();
}

/** Токены: буквы/цифры/дефис; пунктуация и эмодзи отброшены. */
export function textTokens(text: string): string[] {
  return normalizeText(text)
    .replace(/[^a-zа-я0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token !== '');
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sign(value: number): number {
  if (value > 0) return 1;
  if (value < 0) return -1;
  return 0;
}

function countEmoji(text: string, list: readonly string[]): number {
  let count = 0;
  for (const emoji of list) {
    let index = text.indexOf(emoji);
    while (index !== -1) {
      count += 1;
      index = text.indexOf(emoji, index + emoji.length);
    }
  }
  return count;
}

function countPhrases(text: string, phrases: readonly string[]): number {
  let count = 0;
  for (const phrase of phrases) if (text.includes(phrase)) count += 1;
  return count;
}

/**
 * Оценивает настроение текста. Чистая функция; контекст (prior, прошлое
 * настроение, пороги) передаётся явно.
 */
export function evaluateT0(text: string, options: T0Options = {}): T0Result {
  const normalized = normalizeText(text);
  const tokens = textTokens(text);
  const thresholds = options.thresholds ?? DEFAULT_THRESHOLDS;

  // Short-text: точное совпадение целиком — приоритетнее формулы.
  const shortMood = SHORT_TEXT_RU[normalized];
  if (shortMood !== undefined) {
    const score = shortMood === 'good' ? 0.6 : shortMood === 'terrible' ? -0.6 : 0;
    return { mood: shortMood, score, confidence: 0.9, source: 'rules', matched: 'short-text' };
  }

  let positive = 0;
  let negative = 0;
  let intensifiers = 0;

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index] ?? '';
    let polarity = 0;
    if (POSITIVE_SET.has(token)) polarity = 1;
    else if (NEGATIVE_SET.has(token)) polarity = -1;
    else {
      const slang = SLANG_RU[token];
      if (slang === 'good') polarity = 1;
      else if (slang === 'terrible') polarity = -1;
      else {
        // Fallback по основе слова: словоизменительные формы лексикона.
        const stem = stemRu(token);
        if (POSITIVE_STEMS.has(stem)) polarity = 1;
        else if (NEGATIVE_STEMS.has(stem)) polarity = -1;
      }
    }
    if (polarity === 0) continue;

    const prev1 = tokens[index - 1] ?? '';
    const prev2 = tokens[index - 2] ?? '';
    if (NEGATORS_RU.has(prev1) || NEGATORS_RU.has(prev2)) polarity *= -1;
    if (INTENSIFIERS_RU.has(prev1)) intensifiers += 1;

    if (polarity > 0) positive += 1;
    else negative += 1;
  }

  positive += countPhrases(normalized, POSITIVE_PHRASES);
  negative += countPhrases(normalized, NEGATIVE_PHRASES);

  const positiveEmoji = countEmoji(text, POSITIVE_EMOJI);
  const negativeEmoji = countEmoji(text, NEGATIVE_EMOJI);
  const emojiTerm = (positiveEmoji - negativeEmoji) * 0.8;
  const exclamTerm = Math.min((text.match(/!/g) ?? []).length, 3) * 0.1;

  const letters = text.replace(/[^A-Za-zА-Яа-яЁё]/g, '');
  const upper = text.replace(/[^A-ZА-ЯЁ]/g, '').length;
  const capsTerm = (letters.length > 0 ? upper / letters.length : 0) * 0.2;

  const intensifierTerm = intensifiers * 0.5 * sign(positive - negative);
  const net = positive - negative * 1.2 + intensifierTerm + emojiTerm + exclamTerm - capsTerm;

  const wordCount = Math.max(tokens.length, 1);
  const score = Math.tanh(net / (1 + Math.log1p(wordCount)));

  const priorScores = options.priorScores ?? [];
  const prior = priorScores.length === 0 ? 0 : mean(priorScores.slice(-3)) * 0.15;
  const total = clamp(score + prior, -1, 1);

  // Мало текста и нет попадания (оценочного или нейтрального) — подсказку не показываем.
  const hasNeutral = tokens.some((token) =>
    token.split('-').some((part) => NEUTRAL_SET.has(stemRu(part)) || NEUTRAL_RU.includes(part)),
  );
  const hasHit =
    positive > 0 || negative > 0 || positiveEmoji > 0 || negativeEmoji > 0 || hasNeutral;
  if (!hasHit && tokens.length < 3) {
    return { mood: null, score: total, confidence: 0, source: 'rules', matched: 'none' };
  }

  let mood: Mood = total > thresholds.hi ? 'good' : total < thresholds.lo ? 'terrible' : 'normal';

  // Гистерезис: у самой границы держим прошлое настроение, чтобы не «мигало».
  const previous = options.previousMood ?? null;
  if (previous !== null) {
    const nearHi = Math.abs(total - thresholds.hi) < 0.05;
    const nearLo = Math.abs(total - thresholds.lo) < 0.05;
    if (nearHi || nearLo) mood = previous;
  }

  const uncertainty = countPhrases(normalized, UNCERTAINTY_RU);
  const confidence = clamp(Math.abs(total) - uncertainty * 0.05, 0, 1);

  return { mood, score: total, confidence, source: 'rules', matched: 'formula' };
}

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
