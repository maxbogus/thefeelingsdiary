import { describe, expect, it, vi } from 'vitest';
import { buildDigest, entriesInWindow } from '@/features/insights/digest';
import { emptyDoc, type Entry } from '@/entities/entry/schema';

/** Фикстура записи: минимум полей, остальное — переопределением. */
function makeEntry(id: string, createdAt: string, overrides: Partial<Entry> = {}): Entry {
  return {
    id,
    createdAt,
    updatedAt: createdAt,
    title: id,
    mood: 'good',
    doc: emptyDoc(),
    text: '',
    ...overrides,
  };
}

/** Локальная дата: окна дайджеста считаются по локальным суткам, не по UTC. */
const localIso = (year: number, monthIndex: number, day: number, hour = 12): string =>
  new Date(year, monthIndex, day, hour, 0, 0).toISOString();

const NOW = new Date(2026, 11, 7, 18, 0, 0); // 7 декабря 2026, 18:00 (локально)

describe('entriesInWindow (TFD-2.8)', () => {
  it('включает границу (30-й день) и исключает более старые записи', () => {
    const entries = [
      makeEntry('d1', localIso(2026, 11, 1, 0)), // 1 дек, 00:00 — начало 7-дневного окна
      makeEntry('d2', localIso(2026, 10, 30, 23)), // 30 ноя — вне 7 дней
      makeEntry('d3', localIso(2026, 11, 7, 9)), // 7 дек
      makeEntry('d4', localIso(2026, 10, 8, 12)), // 8 ноя — начало 30-дневного окна
      makeEntry('d5', localIso(2026, 10, 7, 12)), // 7 ноя — вне 30 дней
    ];

    expect(entriesInWindow(entries, NOW, 7).map((entry) => entry.id)).toEqual(['d1', 'd3']);
    expect(entriesInWindow(entries, NOW, 30).map((entry) => entry.id)).toEqual([
      'd1',
      'd2',
      'd3',
      'd4',
    ]);
  });

  it('некорректная дата не попадает в окно', () => {
    expect(entriesInWindow([makeEntry('bad', 'не дата')], NOW, 7)).toEqual([]);
  });
});
describe('buildDigest — распределение настроений (TFD-2.8)', () => {
  const entries = [
    makeEntry('a', localIso(2026, 11, 7), { mood: 'good', text: 'радость' }),
    makeEntry('b', localIso(2026, 11, 6), { mood: 'normal', text: 'день' }),
    makeEntry('c', localIso(2026, 11, 5), { mood: 'terrible', text: 'грустно' }),
    makeEntry('d', localIso(2026, 11, 3), { mood: 'good', text: 'счастье' }),
    makeEntry('e', localIso(2026, 10, 27), { mood: null, text: 'запись' }), // 27 ноя — в 30 днях
    makeEntry('old', localIso(2026, 9, 28)), // 28 окт — вне 30 дней
  ];

  it('считает настроения за 7 и 30 дней раздельно', () => {
    const digest = buildDigest(entries, { now: NOW });

    expect(digest.week.total).toBe(4);
    expect(digest.week.moodCounts).toEqual({ good: 2, normal: 1, terrible: 1, unset: 0 });
    expect(digest.month.total).toBe(5);
    expect(digest.month.moodCounts).toEqual({ good: 2, normal: 1, terrible: 1, unset: 1 });
  });
});

describe('buildDigest — средняя длина (TFD-2.8)', () => {
  it('средняя длина в code points по недельному окну', () => {
    const entries = [
      makeEntry('a', localIso(2026, 11, 7), { text: 'а'.repeat(10) }),
      makeEntry('b', localIso(2026, 11, 6), { text: 'а'.repeat(20) }),
      makeEntry('c', localIso(2026, 11, 5), { text: 'а'.repeat(30) }),
    ];

    expect(buildDigest(entries, { now: NOW }).week.avgLength).toBe(20);
  });
});

describe('buildDigest — серия дней подряд (TFD-2.8)', () => {
  const at = (day: number): Entry => makeEntry(`d${String(day)}`, localIso(2026, 11, day));

  it('считает подряд идущие дни, заканчивая сегодняшним', () => {
    expect(buildDigest([at(7), at(6), at(5)], { now: NOW }).streakDays).toBe(3);
  });

  it('не сбрасывается, если сегодня записи ещё нет, но вчера была', () => {
    expect(buildDigest([at(6), at(5)], { now: NOW }).streakDays).toBe(2);
  });

  it('разрыв в середине останавливает серию', () => {
    expect(buildDigest([at(7), at(5)], { now: NOW }).streakDays).toBe(1);
  });

  it('пустой и «пропущенный целиком» день дают 0', () => {
    expect(buildDigest([], { now: NOW }).streakDays).toBe(0);
    expect(buildDigest([at(3)], { now: NOW }).streakDays).toBe(0);
  });
});
describe('buildDigest — частые темы (TFD-2.8)', () => {
  it('фильтрует стоп-слова и короткие токены, считая повторы', () => {
    const entries = [
      makeEntry('a', localIso(2026, 11, 7), { text: 'Радость и счастье каждый день радость' }),
      makeEntry('b', localIso(2026, 11, 6), { text: 'радость и спокойствие' }),
    ];

    const themes = buildDigest(entries, { now: NOW }).themes;
    const counts = new Map(themes.map((theme) => [theme.ngram, theme.count]));

    expect(counts.get('радость')).toBe(3);
    expect(counts.has('и')).toBe(false);
    expect(themes[0]?.ngram).toBe('радость');
  });

  it('уважает themeLimit', () => {
    const entries = [
      makeEntry('a', localIso(2026, 11, 7), { text: 'радость счастье спокойствие любовь' }),
    ];

    expect(buildDigest(entries, { now: NOW, themeLimit: 2 }).themes).toHaveLength(2);
  });
});

describe('buildDigest — тренд T0 (TFD-2.8)', () => {
  it('up: вторая половина позитивнее первой', () => {
    const entries = [
      makeEntry('a', localIso(2026, 11, 2), { text: 'устала и грустно' }),
      makeEntry('b', localIso(2026, 11, 3), { text: 'плохо и тоскливо' }),
      makeEntry('c', localIso(2026, 11, 5), { text: 'радость и счастье' }),
      makeEntry('d', localIso(2026, 11, 6), { text: 'отлично и радость' }),
    ];

    expect(buildDigest(entries, { now: NOW }).trend.direction).toBe('up');
  });

  it('down: вторая половина негативнее первой', () => {
    const entries = [
      makeEntry('a', localIso(2026, 11, 2), { text: 'радость и счастье' }),
      makeEntry('b', localIso(2026, 11, 3), { text: 'отлично и радость' }),
      makeEntry('c', localIso(2026, 11, 5), { text: 'устала и грустно' }),
      makeEntry('d', localIso(2026, 11, 6), { text: 'плохо и тоскливо' }),
    ];

    expect(buildDigest(entries, { now: NOW }).trend.direction).toBe('down');
  });

  it('flat: нейтральный текст или пусто', () => {
    const neutral = ['2', '3', '5', '6'].map((day) =>
      makeEntry(`d${day}`, localIso(2026, 11, Number(day)), { text: 'день' }),
    );

    expect(buildDigest(neutral, { now: NOW }).trend.direction).toBe('flat');
    expect(buildDigest([], { now: NOW }).trend.direction).toBe('flat');
  });
});

describe('buildDigest — пустой период и сеть (TFD-2.8)', () => {
  it('пустой период: нули и пустое состояние', () => {
    const digest = buildDigest([], { now: NOW });

    expect(digest.empty).toBe(true);
    expect(digest.week.total).toBe(0);
    expect(digest.month.total).toBe(0);
    expect(digest.streakDays).toBe(0);
    expect(digest.themes).toEqual([]);
    expect(digest.trend).toEqual({ direction: 'flat', fromAvg: 0, toAvg: 0 });
  });

  it('только старые записи тоже дают пустой период', () => {
    const digest = buildDigest([makeEntry('old', localIso(2026, 9, 1))], { now: NOW });
    expect(digest.empty).toBe(true);
  });

  it('не делает сетевых вызовов', () => {
    const fetchSpy = vi.fn(() => {
      throw new Error('network disabled');
    });
    vi.stubGlobal('fetch', fetchSpy);
    try {
      buildDigest([makeEntry('a', localIso(2026, 11, 7), { text: 'радость' })], { now: NOW });
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
