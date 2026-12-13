import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { env } from 'node:process';
import { test } from '@playwright/test';

/**
 * Бенч хранилища — базлайн IndexedDB (TFD-3.8).
 *
 * Меряет ТЕКУЩУЮ архитектуру в реальном Chromium через raw IndexedDB API (не
 * fake-indexeddb): вставка 5000 записей в одной транзакции, p95 чтения месяца
 * (`getAllFromIndex('createdAt', range)`) и p95 in-memory подстрочного поиска
 * (ровно как продовый `filterEntries`: normalize lower+ё→е + includes). Числа
 * сравниваются с кандидатом sqlite-wasm (`scripts/storage_bench.mjs`).
 */

interface IdbResult {
  readonly count: number;
  readonly iterations: number;
  readonly query: string;
  readonly insertMs: number;
  readonly month: { readonly p50: number; readonly p95: number; readonly count: number };
  readonly search: { readonly p50: number; readonly p95: number; readonly hits: number };
  readonly dbBytesDelta: number | null;
}

const OUT = env.BENCH_OUT ?? 'bench-results/storage-idb.json';
const COUNT = 5000;
const ITERATIONS = 30;
const QUERY = 'елку';

test('indexeddb baseline @5000', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');

  const result = await page.evaluate(
    async ({ count, iterations, query }): Promise<IdbResult> => {
      const normalize = (text: string): string => text.toLowerCase().replaceAll('ё', 'е');
      const asError = (error: unknown): Error =>
        error instanceof Error ? error : new Error(String(error));
      const base = Date.UTC(2024, 0, 1, 12, 0, 0);
      const entries = Array.from({ length: count }, (_, index) => {
        const createdAt = new Date(base + index * 3 * 60 * 60 * 1000).toISOString();
        return {
          id: `entry-${String(index)}`,
          createdAt,
          title: `Запись номер ${String(index)} про Ёлку`,
          text: 'Сегодня был обычный день, о котором хочется вспомнить, и в нём была ёлка и радость. '.repeat(
            4,
          ),
        };
      });
      const percentile = (sorted: number[], share: number): number =>
        sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0;
      const stats = (samples: number[]) => {
        const sorted = [...samples].sort((a, b) => a - b);
        return { p50: percentile(sorted, 0.5), p95: percentile(sorted, 0.95) };
      };

      const dbName = `tfd-bench-${String(Date.now())}`;
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(dbName, 1);
        request.onupgradeneeded = () => {
          const store = request.result.createObjectStore('entries', { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt');
        };
        request.onsuccess = () => {
          resolve(request.result);
        };
        request.onerror = () => {
          reject(asError(request.error));
        };
      });

      const estimateBefore = await navigator.storage.estimate();
      const insertStart = performance.now();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('entries', 'readwrite');
        const store = tx.objectStore('entries');
        for (const entry of entries) store.put(entry);
        tx.oncomplete = () => {
          resolve();
        };
        tx.onerror = () => {
          reject(asError(tx.error));
        };
      });
      const insertMs = performance.now() - insertStart;
      const estimateAfter = await navigator.storage.estimate();
      const dbBytesDelta =
        estimateBefore.usage !== undefined && estimateAfter.usage !== undefined
          ? estimateAfter.usage - estimateBefore.usage
          : null;

      // Чтение месяца: диапазон по индексу createdAt.
      const monthStart = '2025-06-01T00:00:00.000Z';
      const monthEnd = '2025-07-01T00:00:00.000Z';
      const monthSamples: number[] = [];
      let monthCount = 0;
      for (let run = 0; run < iterations; run += 1) {
        const started = performance.now();
        const rows = await new Promise<unknown[]>((resolve, reject) => {
          const tx = db.transaction('entries', 'readonly');
          const request = tx
            .objectStore('entries')
            .index('createdAt')
            .getAll(IDBKeyRange.bound(monthStart, monthEnd, false, true));
          request.onsuccess = () => {
            resolve(request.result);
          };
          request.onerror = () => {
            reject(asError(request.error));
          };
        });
        monthSamples.push(performance.now() - started);
        monthCount = rows.length;
      }

      // Поиск: весь набор в память + подстрочный фильтр (продовый путь).
      const all = await new Promise<{ title: string; text: string }[]>((resolve, reject) => {
        const tx = db.transaction('entries', 'readonly');
        const request = tx.objectStore('entries').getAll();
        request.onsuccess = () => {
          resolve(
            (request.result as { title: string; text: string }[]).map((entry) => ({
              title: normalize(entry.title),
              text: normalize(entry.text),
            })),
          );
        };
        request.onerror = () => {
          reject(asError(request.error));
        };
      });
      const needle = normalize(query);
      const searchSamples: number[] = [];
      let hits = 0;
      for (let run = 0; run < iterations; run += 1) {
        const started = performance.now();
        let rows = 0;
        for (const entry of all) {
          if (entry.title.includes(needle) || entry.text.includes(needle)) rows += 1;
        }
        searchSamples.push(performance.now() - started);
        hits = rows;
      }

      db.close();
      indexedDB.deleteDatabase(dbName);

      return {
        count,
        iterations,
        query,
        insertMs,
        month: { ...stats(monthSamples), count: monthCount },
        search: { ...stats(searchSamples), hits },
        dbBytesDelta,
      };
    },
    { count: COUNT, iterations: ITERATIONS, query: QUERY },
  );

  console.log('[idb-bench]', JSON.stringify(result));
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
});
