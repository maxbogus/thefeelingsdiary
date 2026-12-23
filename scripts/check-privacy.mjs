#!/usr/bin/env node
/**
 * Гейт приватности (TFD-1.9, ADR-007).
 *
 * Контракт SPEC §6: без согласия — 0 запросов к сторонним origin; аналитика
 * (Яндекс.Метрика) живёт только в consent-модуле `src/features/analytics/`,
 * Webvisor выключен; referrer не утекает; сборка идёт со строгим CSP.
 * Проверки:
 *   1. строки `metrika`/`webvisor`/`mc.yandex` в `src/` и `index.html` есть
 *      ТОЛЬКО в `src/features/analytics/` (тестовые файлы пропускаем — они не
 *      поставляются в бандл); runtime-гарантию «0 cross-origin без согласия»
 *      даёт e2e (`e2e/privacy.spec.ts`);
 *   2. `index.html` содержит `<meta name="referrer" content="no-referrer">`;
 *   3. в собранном `dist/index.html` есть CSP-meta с нужными директивами.
 *
 * Выход с кодом 1 — гейт не пройден. Запуск: `make privacy-check`.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC_DIR = 'src';
const INDEX = 'index.html';
const DIST_DIR = 'dist';
const DIST_INDEX = join(DIST_DIR, 'index.html');
/** Единственное место, где допустима аналитика (ADR-007). */
const ALLOWED_ANALYTICS_DIR = join('src', 'features', 'analytics');

/** Строки аналитики, которых не должно быть ни в исходниках, ни в сборке. */
const ANALYTICS = [/metrika/i, /webvisor/i, /mc\.yandex/i];

/** Директивы, обязательные в CSP (ADR-003 §CSP, SPEC §6). */
const CSP_REQUIRED = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "connect-src 'self'",
];

const problems = [];
const notes = [];

function fail(message) {
  problems.push(message);
}

/** Рекурсивно собирает файлы под `dir`, прошедшие `keep`. */
function listFiles(dir, keep) {
  if (!existsSync(dir)) return [];
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...listFiles(full, keep));
    else if (keep(full)) files.push(full);
  }
  return files;
}

/** Файл лежит в consent-модуле аналитики (единственное место, где она разрешена). */
function isAllowedAnalyticsPath(file) {
  const normalized = file.replaceAll('\\', '/');
  const allowed = ALLOWED_ANALYTICS_DIR.replaceAll('\\', '/');
  return normalized.startsWith(`${allowed}/`);
}

/**
 * Аналитика разрешена ровно в одном модуле (ADR-007) и только за согласием.
 * В остальных файлах строки `metrika`/`mc.yandex` — запрет: так аналитика не
 * расползается по коду. Рантайм-гарантию «без согласия — 0 cross-origin»
 * проверяет e2e (`e2e/privacy.spec.ts`), поэтому `dist/` построчно не сканим.
 */
function checkAnalytics() {
  const isSource = (file) => /\.(ts|tsx|css|html)$/.test(file) && !/\.test\./.test(file);
  for (const file of [INDEX, ...listFiles(SRC_DIR, isSource)]) {
    if (isAllowedAnalyticsPath(file)) continue;
    const text = readFileSync(file, 'utf8');
    for (const pattern of ANALYTICS) {
      if (pattern.test(text)) {
        fail(
          `исходники: ${file} содержит "${pattern.source}" вне ${ALLOWED_ANALYTICS_DIR} (ADR-007 — аналитика только в consent-модуле)`,
        );
      }
    }
  }
}

function checkReferrer() {
  const html = readFileSync(INDEX, 'utf8');
  if (!/name=["']referrer["'][^>]*content=["']no-referrer["']/i.test(html)) {
    fail(`${INDEX}: нет <meta name="referrer" content="no-referrer">`);
  }
}

function decodeEntities(value) {
  return value
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function extractCspPolicy(html) {
  const tag = html.match(/<meta[^>]*http-equiv=["']Content-Security-Policy["'][^>]*>/i);
  if (tag === null) return null;
  const match = tag[0].match(/content="([^"]*)"/i) ?? tag[0].match(/content='([^']*)'/i);
  // Vite сериализует `'` как `&#39;`; браузер декодирует обратно перед
  // разбором CSP, поэтому сравниваем уже декодированное значение.
  return match === null ? null : decodeEntities(match[1]);
}

function checkDistCsp() {
  if (!existsSync(DIST_INDEX)) {
    notes.push('dist/index.html отсутствует — CSP в сборке не проверялась (make build)');
    return;
  }
  const policy = extractCspPolicy(readFileSync(DIST_INDEX, 'utf8'));
  if (policy === null) {
    fail(`${DIST_INDEX}: нет <meta http-equiv="Content-Security-Policy"> (TFD-1.9)`);
    return;
  }
  for (const directive of CSP_REQUIRED) {
    if (!policy.includes(directive)) fail(`${DIST_INDEX}: CSP не содержит "${directive}"`);
  }
  notes.push(`CSP в сборке: ${policy}`);
}

checkAnalytics();
checkReferrer();
checkDistCsp();

for (const note of notes) console.log(`  · ${note}`);

if (problems.length > 0) {
  console.error('\n✗ Приватность не выполнена:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

console.log(
  '\n✓ Приватность: аналитика только в consent-модуле, referrer no-referrer, CSP в сборке',
);
