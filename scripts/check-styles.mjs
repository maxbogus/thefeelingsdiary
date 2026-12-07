#!/usr/bin/env node
/**
 * Контракт типографики и каркаса (TFD-1.17).
 *
 * Источник значений — инлайн-стили исходного сайта `thefeelingsdiary.ru`
 * (`<style data-meta="Themed">` и компонентные JSS-блоки из HTML-дампа,
 * снятого 2026-12-07). Скрипт не даёт шкале «уплыть» при правках CSS:
 * каждое значение ниже обязано присутствовать в `src/app/styles/global.css`
 * либо как токен (`--type-*`, `--color-*`, `--size-*`), либо как объявление
 * базового правила (`body { font: var(--type-body) }`).
 *
 * Дополнительно проверяется приватность (SPEC §6): в исходных и собранных CSS
 * не должно быть ссылок на сторонний origin, а все шрифты лежат в `dist/assets`.
 *
 * Выход с кодом 1 — гейт не пройден. Запуск: `make styles-check`.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const GLOBAL_CSS = join('src', 'app', 'styles', 'global.css');
const SRC_CSS_DIR = join('src', 'app', 'styles');
const MAIN_TSX = join('src', 'main.tsx');
const DIST_ASSETS = join('dist', 'assets');

/** Шкала документа: legacy `body, p, h1…h6, sub, button` из `.Themed`. */
const DOCUMENT_SCALE = [
  ['--type-body', '400 16px/24px'],
  ['--type-p', '400 14px/24px'],
  ['--type-h1', '300 96px/112px'],
  ['--type-h2', '300 60px/72px'],
  ['--type-h3', '400 48px/56px'],
  ['--type-h4', '400 34px/36px'],
  ['--type-h5', '400 24px/24px'],
  ['--type-h6', '500 20px/24px'],
  ['--type-sub', '400 16px/24px'],
  ['--type-button', '500 14px/16px'],
];

/** Служебная шкала: `.toolbarLeftPart p`, `.monthLabel`, `.entryTitle`, `.entrySummary p`, `.entryDate`, `.mainRow input`. */
const SERVICE_SCALE = [
  ['--type-brand', '800 20px/24px'],
  ['--type-month', '800 20px/24px'],
  ['--type-entry-title', '700 14px/24px'],
  ['--type-entry-text', '400 13.2px/19.2px'],
  ['--type-date', '400 12px/24px'],
  ['--type-field', '500 20px/28px'],
];

/** Цвета: `.entryDate`, `.disabled`, `.monthLabel`, `.toolbarContainer`, `.listSecondColumn`. */
const COLORS = [
  ['--color-surface', '#f6f6f6'],
  ['--color-text-muted', '#717885'],
  ['--color-text-faint', '#b8bcc2'],
  ['--color-disabled', '#9fa5b0'],
  ['--color-month', 'rgba(70,70,70,0.3)'],
  ['--color-border', 'rgba(33,33,33,0.08)'],
  ['--color-good', '#a3d84d'],
  ['--color-normal', '#e9c056'],
  ['--color-terrible', '#f66c63'],
];

/** Каркас: `.toolbarContainer`/`.container margin-top`, `.addBackground`, `.footerSecondRow img`. */
const LAYOUT = [
  ['--size-toolbar', '56px'],
  ['--size-fab', '56px'],
  ['--size-fab-icon', '24px'],
  ['--size-social', '32px'],
  ['--size-month-header', '56px'],
  ['--size-day-header', '32px'],
  ['--tracking-ui', '0.15px'],
];

/** Базовые правила: селектор → обязательные объявления. */
const BASE_RULES = [
  ['body', ['font: var(--type-body)', 'margin: 0']],
  ['p', ['font: var(--type-p)']],
  ['h1', ['font: var(--type-h1)']],
  ['h2', ['font: var(--type-h2)']],
  ['h3', ['font: var(--type-h3)']],
  ['h4', ['font: var(--type-h4)']],
  ['h5', ['font: var(--type-h5)']],
  ['h6', ['font: var(--type-h6)']],
  ['sub', ['font: var(--type-sub)']],
  ['button', ['font: var(--type-button)']],
  ['svg', ['cursor: pointer']],
];

/** Локальные шрифты: без этих файлов legacy-шкала падает на системные. */
const FONT_IMPORTS = [
  'nunito/cyrillic-300.css',
  'nunito/cyrillic-400.css',
  'nunito/cyrillic-500.css',
  'nunito/cyrillic-700.css',
  'nunito/cyrillic-800.css',
  'nunito/latin-300.css',
  'nunito/latin-400.css',
  'nunito/latin-500.css',
  'nunito/latin-700.css',
  'nunito/latin-800.css',
  'roboto/cyrillic-400.css',
  'roboto/cyrillic-500.css',
  'roboto/latin-400.css',
  'roboto/latin-500.css',
];

const problems = [];
const notes = [];

function fail(message) {
  problems.push(message);
}

function normalize(value) {
  return value
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ',')
    .replace(/\s*\/\s*/g, '/')
    .trim()
    .toLowerCase();
}

function readText(file) {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    fail(`${file}: не читается (${String(error)})`);
    return '';
  }
}

/** Грубый, но предсказуемый разбор CSS: правило → тело (медиа-запросы не важны). */
function parseRules(css) {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = new Map();
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  let match = pattern.exec(stripped);
  while (match !== null) {
    const selector = match[1].trim();
    const body = match[2];
    rules.set(selector, `${rules.get(selector) ?? ''} ${body}`);
    match = pattern.exec(stripped);
  }
  return rules;
}

function parseCustomProperties(css) {
  const properties = new Map();
  const pattern = /--([a-z0-9-]+)\s*:\s*([^;]+);/g;
  let match = pattern.exec(css);
  while (match !== null) {
    properties.set(`--${match[1]}`, match[2]);
    match = pattern.exec(css);
  }
  return properties;
}

function checkTokens(properties, entries, kind) {
  for (const [token, expected] of entries) {
    const actual = properties.get(token);
    if (actual === undefined) {
      fail(`${GLOBAL_CSS}: нет токена ${token} (${kind})`);
      continue;
    }
    if (!normalize(actual).startsWith(normalize(expected))) {
      fail(`${GLOBAL_CSS}: ${token} = "${actual.trim()}", ожидалось начало "${expected}"`);
    }
  }
}

function checkFontFamilies(properties) {
  const body = properties.get('--font-body');
  const date = properties.get('--font-date');
  if (body === undefined || !/^['"]?nunito['"]?/i.test(body.trim())) {
    fail(`${GLOBAL_CSS}: --font-body должен начинаться с Nunito (локальный @fontsource)`);
  }
  if (date === undefined || !/^['"]?roboto['"]?/i.test(date.trim())) {
    fail(`${GLOBAL_CSS}: --font-date должен начинаться с Roboto (локальный @fontsource)`);
  }
}

function checkBaseRules(rules) {
  for (const [selector, declarations] of BASE_RULES) {
    const body = rules.get(selector);
    if (body === undefined) {
      fail(`${GLOBAL_CSS}: нет базового правила "${selector}"`);
      continue;
    }
    const normalized = normalize(body);
    for (const declaration of declarations) {
      if (!normalized.includes(normalize(declaration))) {
        fail(`${GLOBAL_CSS}: ${selector} должен содержать "${declaration}"`);
      }
    }
  }
}

function checkFontImports() {
  const source = readText(MAIN_TSX);
  if (source === '') return;
  for (const specifier of FONT_IMPORTS) {
    const importPath = `@fontsource/${specifier}`;
    const present = source.includes(`'${importPath}'`) || source.includes(`"${importPath}"`);
    if (!present) fail(`${MAIN_TSX}: нет импорта '${importPath}' (локальные шрифты, ADR-001)`);
  }
}

function listCss(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return listCss(full);
    return entry.name.endsWith('.css') ? [full] : [];
  });
}

const REMOTE_URL = /url\(\s*['"]?\s*(?:https?:)?\/\//i;

function checkNoRemoteUrls(files) {
  for (const file of files) {
    if (REMOTE_URL.test(readFileSync(file, 'utf8'))) {
      fail(`${file}: ссылка на сторонний origin (SPEC §6 — 0 cross-origin)`);
    }
  }
}

function checkDist() {
  if (!existsSync(DIST_ASSETS)) {
    notes.push('dist/assets отсутствует — шрифты в сборке не проверялись (make build)');
    return;
  }

  const files = readdirSync(DIST_ASSETS);
  const fonts = files.filter((file) => file.endsWith('.woff2'));
  if (fonts.length === 0) {
    fail(`${DIST_ASSETS}: нет ни одного .woff2 — шрифты не попали в сборку`);
    return;
  }

  let total = 0;
  for (const file of fonts) total += statSync(join(DIST_ASSETS, file)).size;
  notes.push(`woff2 в сборке: ${String(fonts.length)} файлов, ${(total / 1024).toFixed(1)} КиБ`);

  const cssFiles = files
    .filter((file) => file.endsWith('.css'))
    .map((file) => join(DIST_ASSETS, file));
  checkNoRemoteUrls(cssFiles);

  for (const file of cssFiles) {
    const css = readFileSync(file, 'utf8');
    const pattern = /url\(\s*['"]?(\.?\/?[^'")]+\.woff2)['"]?\s*\)/g;
    let match = pattern.exec(css);
    while (match !== null) {
      // Vite пишет url(/assets/<file>.woff2) — сравниваем по имени файла.
      const referenced = match[1].split('/').pop();
      if (referenced === undefined || !files.includes(referenced)) {
        fail(`${file}: ссылается на отсутствующий шрифт ${String(referenced)}`);
      }
      match = pattern.exec(css);
    }
  }
}

function main() {
  const globalCss = readText(GLOBAL_CSS);
  const properties = parseCustomProperties(globalCss);
  const rules = parseRules(globalCss);

  checkTokens(properties, DOCUMENT_SCALE, 'шкала документа');
  checkTokens(properties, SERVICE_SCALE, 'служебная шкала');
  checkTokens(properties, COLORS, 'цвета legacy');
  checkTokens(properties, LAYOUT, 'каркас');
  checkFontFamilies(properties);
  checkBaseRules(rules);
  checkFontImports();
  checkNoRemoteUrls(listCss(SRC_CSS_DIR));
  checkDist();

  for (const note of notes) console.log(`  · ${note}`);

  if (problems.length > 0) {
    console.error('\n✗ Контракт типографики не выполнен:');
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }

  console.log('\n✓ Типографика и каркас соответствуют старому сайту, шрифты локальные');
}

main();
