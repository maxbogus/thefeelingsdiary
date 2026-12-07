import { describe, expect, it } from 'vitest';
import { emptyDoc, type Entry } from '@/entities/entry/schema';
import { buildFeed, PAGE_SIZE } from '@/features/list/feed';

function makeEntry(id: string, createdAt: string): Entry {
  return {
    id,
    createdAt,
    updatedAt: createdAt,
    title: id,
    mood: 'good',
    doc: emptyDoc(),
    text: '',
  };
}

const localIso = (year: number, monthIndex: number, day: number): string =>
  new Date(year, monthIndex, day, 12, 0, 0).toISOString();

/** Записи идут как их отдаёт репозиторий: новые сверху. */
const newestFirst = (count: number): Entry[] =>
  Array.from({ length: count }, (_, index) =>
    makeEntry(`entry-${String(index)}`, new Date(2026, 11, 7, 12, 0, 0 - index).toISOString()),
  );

describe('buildFeed', () => {
  it('отдаёт первую порцию и честные счётчики', () => {
    const feed = buildFeed(newestFirst(120), PAGE_SIZE);

    expect(feed.shown).toBe(PAGE_SIZE);
    expect(feed.total).toBe(120);
    expect(feed.months).toHaveLength(1);
    expect(feed.months[0]?.total).toBe(120);
  });

  it('не отдаёт больше, чем есть записей', () => {
    const feed = buildFeed(newestFirst(3), PAGE_SIZE);

    expect(feed.shown).toBe(3);
    expect(feed.total).toBe(3);
    expect(feed.months[0]?.days[0]?.entries).toHaveLength(3);
  });

  it('счётчик месяца берётся из полного набора, а не из окна (TFD-1.32)', () => {
    const entries = newestFirst(80);
    const feed = buildFeed(entries, 10);

    expect(feed.months[0]?.days.flatMap((day) => day.entries)).toHaveLength(10);
    // Заголовок месяца не должен «усыхать» до размера окна.
    expect(feed.months[0]?.total).toBe(80);
  });

  it('переходит через границу месяца и не теряет второй месяц', () => {
    const entries = [
      makeEntry('dec', localIso(2026, 11, 7)),
      makeEntry('nov', localIso(2026, 10, 20)),
      makeEntry('sep', localIso(2026, 8, 1)),
    ];

    const feed = buildFeed(entries, 2);

    expect(feed.months.map((month) => month.key)).toEqual(['2026-12', '2026-11']);
    expect(feed.months[1]?.total).toBe(1);
    expect(feed.shown).toBe(2);
  });

  it('дни внутри месяца сохраняют порядок и подписи', () => {
    const now = new Date(2026, 11, 7, 18, 0, 0);
    const entries = [
      makeEntry('today', localIso(2026, 11, 7)),
      makeEntry('yesterday', localIso(2026, 11, 6)),
    ];

    const feed = buildFeed(entries, PAGE_SIZE, now);

    expect(feed.months[0]?.days.map((day) => day.label)).toEqual(['Сегодня', 'Вчера']);
    expect(feed.months[0]?.days[0]?.entries.map((entry) => entry.id)).toEqual(['today']);
  });

  it('пустой вход даёт пустую ленту', () => {
    expect(buildFeed([], PAGE_SIZE)).toEqual({ months: [], shown: 0, total: 0 });
  });

  it('нулевой лимит не отдаёт строк, но сохраняет общий счётчик', () => {
    const feed = buildFeed(newestFirst(5), 0);

    expect(feed.months).toEqual([]);
    expect(feed.shown).toBe(0);
    expect(feed.total).toBe(5);
  });
});
