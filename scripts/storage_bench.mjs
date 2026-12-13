#!/usr/bin/env node
/**
 * Бенч хранилища — кандидат sqlite-wasm (TFD-3.8, ADR-003).
 *
 * Сравниваем текущую архитектуру (IndexedDB + in-memory поиск; её меряет
 * браузерный харнесс `benchmarks/browser/idb-bench.spec.ts`) с кандидатом —
 * SQLite через @sqlite.org/sqlite-wasm 3.55 (Apache-2.0). Этот скрипт гоняет
 * ТОЛЬКО sqlite в Node (node-сборка пакета, wasm в V8 — те же движковые условия,
 * что и у Chromium) + меряет in-memory подстрочный поиск (чистый JS, ровно как
 * продовый `filterEntries`).
 *
 * Метрики (на 5 000 записей): время вставки пачки, p95 поиска по подстроке,
 * p95 чтения месяца, размер БД. Порог из TFD-3.8: p95 поиска < 20 мс и
 * вставка 5 000 < 3 с.
 *
 * Семантика поиска = прод: normalize (lower + ё→е) + подстрока. Для sqlite
 * храним нормализованную `searchText`, иначе «ёлку» не находится по «елку».
 *
 * Запуск: `node scripts/storage_bench.mjs` (или `make storage-bench`).
 */

import init from '@sqlite.org/sqlite-wasm';
import { mkdirSync, writeFileSync } from 'node:fs';

const COUNT = 5000;
const ITERATIONS = 30;
const QUERY = 'елку'; // совпадает со всеми (худший случай), как в search.perf.test.ts

/** Локальная нормализация — 1:1 с `src/entities/entry/search.ts`. */
function normalizeText(text) {
  return text.toLowerCase().replaceAll('ё', 'е');
}

/** Идентичный генератор в браузерном харнессе (idb-bench.spec.ts). */
function makeEntries(count) {
  const base = Date.UTC(2024, 0, 1, 12, 0, 0);
  return Array.from({ length: count }, (_, index) => {
    // ~24 месяца по ~208 записей/месяц — чтобы чтение месяца было осмысленным.
    const createdAt = new Date(base + index * 3 * 60 * 60 * 1000).toISOString();
    const title = `Запись номер ${String(index)} про Ёлку`;
    const text =
      'Сегодня был обычный день, о котором хочется вспомнить, и в нём была ёлка и радость. '.repeat(
        4,
      );
    return { id: `entry-${String(index)}`, createdAt, title, text };
  });
}

function percentile(sorted, share) {
  const index = Math.min(sorted.length - 1, Math.floor(sorted.length * share));
  return sorted[index] ?? 0;
}

function stats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    max: sorted[sorted.length - 1] ?? 0,
  };
}

async function benchSqlite(entries) {
  const sqlite3 = await init();
  const db = new sqlite3.oo1.DB(':memory:', 'c');
  db.exec(
    'CREATE TABLE entries(id TEXT PRIMARY KEY, createdAt TEXT NOT NULL, searchText TEXT NOT NULL);',
  );

  // Вставка пачки в одной транзакции через prepared statement.
  const insert = db.prepare('INSERT INTO entries(id, createdAt, searchText) VALUES(?, ?, ?)');
  const insertStart = performance.now();
  db.exec('BEGIN');
  for (const entry of entries) {
    insert.bind([entry.id, entry.createdAt, normalizeText(`${entry.title} ${entry.text}`)]);
    insert.step();
    insert.reset();
  }
  db.exec('COMMIT');
  insert.finalize();
  const insertMs = performance.now() - insertStart;

  // Чтение месяца: диапазон по ISO-строке createdAt (лексикографический порядок).
  const monthStart = '2025-06-01T00:00:00.000Z';
  const monthEnd = '2025-07-01T00:00:00.000Z';
  const monthStmt = db.prepare('SELECT id FROM entries WHERE createdAt >= ? AND createdAt < ?');
  const monthSamples = [];
  let monthCount = 0;
  for (let run = 0; run < ITERATIONS; run += 1) {
    const started = performance.now();
    monthStmt.bind([monthStart, monthEnd]);
    let rows = 0;
    while (monthStmt.step()) {
      void monthStmt.get(0);
      rows += 1;
    }
    monthStmt.reset();
    monthSamples.push(performance.now() - started);
    monthCount = rows;
  }
  monthStmt.finalize();

  // Поиск по подстроке (LIKE '%q%') — та же семантика, что in-memory.
  const likeStmt = db.prepare("SELECT id FROM entries WHERE searchText LIKE '%' || ? || '%'");
  const likeSamples = [];
  let likeHits = 0;
  for (let run = 0; run < ITERATIONS; run += 1) {
    const started = performance.now();
    likeStmt.bind([QUERY]);
    let rows = 0;
    while (likeStmt.step()) {
      void likeStmt.get(0);
      rows += 1;
    }
    likeStmt.reset();
    likeSamples.push(performance.now() - started);
    likeHits = rows;
  }
  likeStmt.finalize();

  // FTS5 с trigram-токенайзером — ускоряет подстроку через виртуальную таблицу.
  let fts;
  try {
    db.exec("CREATE VIRTUAL TABLE ft USING fts5(searchText, tokenize='trigram');");
    db.exec('INSERT INTO ft(searchText) SELECT searchText FROM entries;');
    const ftsStmt = db.prepare("SELECT rowid FROM ft WHERE searchText LIKE '%' || ? || '%'");
    const ftsSamples = [];
    let ftsHits = 0;
    for (let run = 0; run < ITERATIONS; run += 1) {
      const started = performance.now();
      ftsStmt.bind([QUERY]);
      let rows = 0;
      while (ftsStmt.step()) {
        void ftsStmt.get(0);
        rows += 1;
      }
      ftsStmt.reset();
      ftsSamples.push(performance.now() - started);
      ftsHits = rows;
    }
    ftsStmt.finalize();
    fts = { ...stats(ftsSamples), hits: ftsHits };
  } catch (error) {
    fts = { error: String(error) };
  }

  const dbBytes = sqlite3.capi.sqlite3_js_db_export(db.pointer).length;
  const version = sqlite3.version?.libVersion ?? 'unknown';
  db.close();

  return {
    version,
    insertMs,
    month: { ...stats(monthSamples), count: monthCount },
    like: { ...stats(likeSamples), hits: likeHits },
    fts,
    dbBytes,
  };
}

function benchInMemory(entries) {
  const haystacks = entries.map((entry) => ({
    title: normalizeText(entry.title),
    text: normalizeText(entry.text),
  }));
  const query = normalizeText(QUERY);
  const samples = [];
  let hits = 0;
  for (let run = 0; run < ITERATIONS; run += 1) {
    const started = performance.now();
    let rows = 0;
    for (const haystack of haystacks) {
      if (haystack.title.includes(query) || haystack.text.includes(query)) rows += 1;
    }
    samples.push(performance.now() - started);
    hits = rows;
  }
  return { ...stats(samples), hits };
}

function fmt(value) {
  return typeof value === 'number' ? value.toFixed(2) : String(value);
}

async function main() {
  const entries = makeEntries(COUNT);
  console.log(
    `[storage-bench] N=${String(COUNT)}, iterations=${String(ITERATIONS)}, query="${QUERY}"`,
  );

  const inMemory = benchInMemory(entries);
  console.log('\n— in-memory подстрочный поиск (продовый путь, V8) —');
  console.log(
    `  p50=${fmt(inMemory.p50)} мс  p95=${fmt(inMemory.p95)} мс  max=${fmt(inMemory.max)} мс  hits=${String(inMemory.hits)}`,
  );

  const sqlite = await benchSqlite(entries);
  console.log(`\n— sqlite-wasm ${sqlite.version} (node, wasm) —`);
  console.log(`  вставка 5000: ${fmt(sqlite.insertMs)} мс`);
  console.log(
    `  чтение месяца: p95=${fmt(sqlite.month.p95)} мс (${String(sqlite.month.count)} строк/мес)`,
  );
  console.log(
    `  поиск подстрока (LIKE): p95=${fmt(sqlite.like.p95)} мс  hits=${String(sqlite.like.hits)}`,
  );
  if (sqlite.fts && sqlite.fts.p95 !== undefined) {
    console.log(`  поиск подстрока (FTS5 trigram): p95=${fmt(sqlite.fts.p95)} мс`);
  } else if (sqlite.fts?.error) {
    console.log(`  FTS5: ${sqlite.fts.error}`);
  }
  console.log(`  размер БД: ${(sqlite.dbBytes / 1024).toFixed(1)} КиБ`);

  const result = {
    generatedAt: new Date().toISOString(),
    count: COUNT,
    iterations: ITERATIONS,
    query: QUERY,
    inMemory,
    sqlite,
  };
  if (process.env.BENCH_WRITE === '1') {
    mkdirSync('bench-results', { recursive: true });
    writeFileSync('bench-results/storage-sqlite.json', `${JSON.stringify(result, null, 2)}\n`);
    console.log('\n[storage-bench] записано bench-results/storage-sqlite.json');
  }
}

await main();
