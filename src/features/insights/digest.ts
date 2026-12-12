import type { Entry } from '@/entities/entry/schema';
import { evaluateT0, textTokens } from '@/ml/rules/t0';

/**
 * Недельный дайджест на устройстве (TFD-2.8).
 *
 * Чистое ядро без сети и LLM: распределение настроений, средняя длина,
 * серия дней подряд, частые n-граммы и тренд T0-оценок. Окна считаются по
 * локальной дате, чтобы границы суток не зависели от часового пояса.
 */

export const DIGEST_WINDOWS = [7, 30] as const;
export const DEFAULT_THEME_LIMIT = 5;

/** Минимальная длина токена для «тем»: короткие служебные слова отбрасываются. */
const MIN_THEME_TOKEN = 3;
/** Порог, ниже которого изменение средней оценки считается «плоским». */
const TREND_FLAT_EPSILON = 0.05;

export interface MoodCounts {
  readonly good: number;
  readonly normal: number;
  readonly terrible: number;
  readonly unset: number;
}

export interface DigestWindow {
  readonly days: number;
  readonly total: number;
  readonly moodCounts: MoodCounts;
  readonly avgLength: number;
}

export interface ThemeCount {
  readonly ngram: string;
  readonly count: number;
  readonly size: 1 | 2;
}

export interface DigestTrend {
  readonly direction: 'up' | 'down' | 'flat';
  readonly fromAvg: number;
  readonly toAvg: number;
}

export interface WeeklyDigest {
  readonly now: string;
  readonly week: DigestWindow;
  readonly month: DigestWindow;
  readonly streakDays: number;
  readonly themes: readonly ThemeCount[];
  readonly trend: DigestTrend;
  readonly empty: boolean;
}

export interface BuildDigestOptions {
  readonly now?: Date;
  readonly themeLimit?: number;
}

/** Русские стоп-слова (нормализованы: нижний регистр, ё→е). */
const STOPWORDS: ReadonlySet<string> = new Set([
  'и',
  'в',
  'во',
  'не',
  'на',
  'я',
  'что',
  'он',
  'с',
  'со',
  'как',
  'а',
  'то',
  'все',
  'она',
  'так',
  'его',
  'но',
  'да',
  'ты',
  'к',
  'у',
  'же',
  'вы',
  'за',
  'бы',
  'по',
  'только',
  'ее',
  'мне',
  'было',
  'вот',
  'от',
  'меня',
  'еще',
  'нет',
  'о',
  'из',
  'ему',
  'теперь',
  'когда',
  'даже',
  'ну',
  'вдруг',
  'ли',
  'если',
  'уже',
  'или',
  'ни',
  'быть',
  'был',
  'него',
  'до',
  'вас',
  'вам',
  'ведь',
  'там',
  'потом',
  'себя',
  'ничего',
  'ей',
  'может',
  'они',
  'тут',
  'где',
  'есть',
  'надо',
  'ней',
  'для',
  'мы',
  'тебя',
  'их',
  'чем',
  'была',
  'сам',
  'чтоб',
  'без',
  'будто',
  'чего',
  'раз',
  'тоже',
  'себе',
  'под',
  'будет',
  'тогда',
  'кто',
  'этот',
  'того',
  'потому',
  'этого',
  'какой',
  'совсем',
  'ним',
  'здесь',
  'этом',
  'один',
  'почти',
  'мой',
  'тем',
  'чтобы',
  'нее',
  'сейчас',
  'были',
  'куда',
  'зачем',
  'всех',
  'никогда',
  'можно',
  'при',
  'наконец',
  'два',
  'об',
  'другой',
  'хоть',
  'после',
  'над',
  'больше',
  'тот',
  'через',
  'эти',
  'нас',
  'про',
  'всего',
  'них',
  'какая',
  'много',
  'разве',
  'три',
  'эту',
  'моя',
  'впрочем',
  'свою',
  'этой',
  'перед',
  'чуть',
  'том',
  'нельзя',
  'такой',
  'им',
  'более',
  'всегда',
  'конечно',
  'всю',
  'между',
  'это',
  'весь',
  'вся',
  'иногда',
  'лучше',
  'хорошо',
]);

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** `2026-12-07` по локальной дате: сравнение дней не зависит от TZ. */
function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${String(date.getFullYear())}-${month}-${day}`;
}

function timeOf(value: string): number {
  return new Date(value).getTime();
}

/** Длина текста в code points (эмодзи считаются за один символ). */
export function charLength(text: string): number {
  // Code points (как в scripts/metrics.mjs): Array.from не спредит строку,
  // но даёт те же code points, что и `[...text]`, без lint-предупреждения.
  return Array.from(text).length;
}

/** Начало окна: локальные сутки `days − 1` дней назад, 00:00. */
export function windowStart(now: Date, days: number): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
}

/** Записи в окне [начало окна, now]; некорректная дата отбрасывается. */
export function entriesInWindow(entries: readonly Entry[], now: Date, days: number): Entry[] {
  const start = windowStart(now, days).getTime();
  const end = now.getTime();
  return entries.filter((entry) => {
    const time = timeOf(entry.createdAt);
    return !Number.isNaN(time) && time >= start && time <= end;
  });
}
function moodCounts(entries: readonly Entry[]): MoodCounts {
  const counts = { good: 0, normal: 0, terrible: 0, unset: 0 };
  for (const entry of entries) {
    if (entry.mood === null) counts.unset += 1;
    else counts[entry.mood] += 1;
  }
  return counts;
}

function averageLength(entries: readonly Entry[]): number {
  if (entries.length === 0) return 0;
  const total = entries.reduce((sum, entry) => sum + charLength(entry.text), 0);
  return total / entries.length;
}

/** Серия дней подряд с записями, заканчивая сегодняшним (или вчерашним). */
export function recordingStreak(entries: readonly Entry[], now: Date): number {
  const days = new Set<string>();
  for (const entry of entries) {
    const time = timeOf(entry.createdAt);
    if (!Number.isNaN(time)) days.add(dayKey(new Date(time)));
  }

  let cursor = startOfDay(now);
  if (!days.has(dayKey(cursor))) {
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1);
    if (!days.has(dayKey(cursor))) return 0;
  }

  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak += 1;
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1);
  }
  return streak;
}

function isThemeToken(token: string): boolean {
  return token.length >= MIN_THEME_TOKEN && !STOPWORDS.has(token) && !/^\d+$/.test(token);
}

/** Частые n-граммы (униграммы + биграммы) с фильтром стоп-слов. */
export function topThemes(entries: readonly Entry[], limit: number): ThemeCount[] {
  const counts = new Map<string, { count: number; size: 1 | 2 }>();
  const bump = (ngram: string, size: 1 | 2): void => {
    const current = counts.get(ngram);
    if (current === undefined) counts.set(ngram, { count: 1, size });
    else current.count += 1;
  };

  for (const entry of entries) {
    const tokens = textTokens(entry.text).filter(isThemeToken);
    for (let index = 0; index < tokens.length; index += 1) {
      const token = tokens[index] ?? '';
      bump(token, 1);
      const next = tokens[index + 1];
      if (next !== undefined) bump(`${token} ${next}`, 2);
    }
  }

  return [...counts.entries()]
    .map(([ngram, { count, size }]) => ({ ngram, count, size }))
    .sort((left, right) => right.count - left.count || left.ngram.localeCompare(right.ngram))
    .slice(0, Math.max(0, limit));
}

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Тренд T0: средняя оценка первой половины против второй (по времени). */
export function t0Trend(entries: readonly Entry[]): DigestTrend {
  const ordered = [...entries].sort(
    (left, right) => timeOf(left.createdAt) - timeOf(right.createdAt),
  );
  const scores = ordered.map((entry) => evaluateT0(entry.text).score);
  if (scores.length < 2) {
    const only = mean(scores);
    return { direction: 'flat', fromAvg: only, toAvg: only };
  }
  const mid = Math.floor(scores.length / 2);
  const fromAvg = mean(scores.slice(0, mid));
  const toAvg = mean(scores.slice(mid));
  const delta = toAvg - fromAvg;
  const direction =
    delta > TREND_FLAT_EPSILON ? 'up' : delta < -TREND_FLAT_EPSILON ? 'down' : 'flat';
  return { direction, fromAvg, toAvg };
}

function buildWindow(entries: readonly Entry[], days: number): DigestWindow {
  return {
    days,
    total: entries.length,
    moodCounts: moodCounts(entries),
    avgLength: averageLength(entries),
  };
}

/** Собирает недельный дайджест: окна 7/30 дней, серия, темы, тренд T0. */
export function buildDigest(
  entries: readonly Entry[],
  options: BuildDigestOptions = {},
): WeeklyDigest {
  const now = options.now ?? new Date();
  const themeLimit = options.themeLimit ?? DEFAULT_THEME_LIMIT;
  const weekEntries = entriesInWindow(entries, now, DIGEST_WINDOWS[0]);
  const monthEntries = entriesInWindow(entries, now, DIGEST_WINDOWS[1]);

  return {
    now: now.toISOString(),
    week: buildWindow(weekEntries, DIGEST_WINDOWS[0]),
    month: buildWindow(monthEntries, DIGEST_WINDOWS[1]),
    streakDays: recordingStreak(entries, now),
    themes: topThemes(monthEntries, themeLimit),
    trend: t0Trend(monthEntries),
    empty: monthEntries.length === 0,
  };
}
