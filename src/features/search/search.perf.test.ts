import { describe, expect, it } from 'vitest';
import { filterEntries } from '@/entities/entry/filter';
import { emptyDoc, type Entry } from '@/entities/entry/schema';

/**
 * Бюджет поиска (TFD-1.7): p95 на 2 000 записей < 20 мс без индексов и
 * MiniSearch. Запрос совпадает со всеми записями («елку» из «про ёлку»),
 * поэтому меряется худший случай — скан заголовка и тела каждой записи.
 */

function makeEntries(count: number): Entry[] {
  const base = new Date(2026, 11, 7, 12, 0, 0).getTime();
  return Array.from({ length: count }, (_, index) => {
    const createdAt = new Date(base - index * 60_000).toISOString();
    return {
      id: `entry-${String(index)}`,
      createdAt,
      updatedAt: createdAt,
      title: `Запись номер ${String(index)} про Ёлку`,
      mood: 'good' as const,
      doc: emptyDoc(),
      text: 'Сегодня был обычный день, о котором хочется вспомнить. '.repeat(4),
    };
  });
}

describe('производительность поиска (TFD-1.7)', () => {
  it('поиск по 2 000 записей укладывается в p95 < 20 мс', () => {
    const entries = makeEntries(2000);
    const filter = { moods: [], period: 'all', query: 'елку' } as const;
    const samples: number[] = [];

    for (let run = 0; run < 50; run += 1) {
      const started = performance.now();
      filterEntries(entries, filter);
      samples.push(performance.now() - started);
    }

    samples.sort((left, right) => left - right);
    const p95Index = Math.ceil(samples.length * 0.95) - 1;
    const p95 = samples[p95Index] ?? 0;
    console.log(`[bench] поиск 2000 записей: p95=${p95.toFixed(2)} мс`);

    expect(p95).toBeLessThan(20);
  });
});
