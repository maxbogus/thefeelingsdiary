#!/usr/bin/env node
/**
 * Бюджет первого экрана (SPEC §6, TFD-1.5): входной JS-чанк `index-*.js`
 * не больше 150 КиБ gzip.
 *
 * Редактор (TipTap + ProseMirror) и ML-воркер живут в отдельных ленивых чанках
 * и в бюджет первого экрана не входят — но печатаются в отчёте, чтобы рост был
 * виден сразу.
 *
 * Запуск: `node scripts/check-bundle.mjs` (нужен `dist/`),
 * `--allow-missing` — для `make check` без сборки.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const DIST_ASSETS = join('dist', 'assets');
const BUDGET_ENTRY_BYTES = 150 * 1024;
const ENTRY_PATTERN = /^index-.*\.js$/;
const allowMissing = process.argv.includes('--allow-missing');

const problems = [];
const notes = [];

function gzipSize(file) {
  return gzipSync(readFileSync(file), { level: 9 }).length;
}

function kib(bytes) {
  return `${(bytes / 1024).toFixed(1)} КиБ`;
}

function main() {
  if (!existsSync(DIST_ASSETS)) {
    if (allowMissing) {
      console.log('  · dist/ отсутствует — бюджет бандла не проверялся (соберите: make build)');
      return;
    }
    console.error('✗ dist/assets отсутствует. Соберите проект: make build');
    process.exit(1);
  }

  const scripts = readdirSync(DIST_ASSETS).filter((file) => file.endsWith('.js'));
  if (scripts.length === 0) {
    console.error('✗ В dist/assets нет JS-чанков — сборка неполная');
    process.exit(1);
  }

  let entryBytes = 0;
  let lazyBytes = 0;

  const rows = scripts
    .map((file) => {
      const full = join(DIST_ASSETS, file);
      const gzipped = gzipSize(full);
      const isEntry = ENTRY_PATTERN.test(file);
      if (isEntry) entryBytes += gzipped;
      else lazyBytes += gzipped;
      return { file, gzipped, isEntry, raw: statSync(full).size };
    })
    .sort((left, right) => right.gzipped - left.gzipped);

  for (const row of rows) {
    const kind = row.isEntry ? 'первый экран' : 'ленивый чанк';
    console.log(`  · ${row.file} — ${kib(row.gzipped)} gzip (${kind}, ${kib(row.raw)} raw)`);
  }

  if (entryBytes === 0) {
    problems.push('входной чанк index-*.js не найден — бюджет проверить нельзя');
  } else if (entryBytes > BUDGET_ENTRY_BYTES) {
    problems.push(
      `первый экран ${kib(entryBytes)} gzip > бюджета ${kib(BUDGET_ENTRY_BYTES)} (SPEC §6)`,
    );
  } else {
    notes.push(
      `первый экран: ${kib(entryBytes)} из ${kib(BUDGET_ENTRY_BYTES)}, ` +
        `запас ${kib(BUDGET_ENTRY_BYTES - entryBytes)}`,
    );
  }

  if (lazyBytes > 0) notes.push(`ленивые чанки (вне бюджета): ${kib(lazyBytes)} gzip`);

  for (const note of notes) console.log(`  · ${note}`);

  if (problems.length > 0) {
    console.error('\n✗ Бюджет бандла не пройден:');
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }

  console.log('\n✓ Бюджет первого экрана соблюдён');
}

main();
