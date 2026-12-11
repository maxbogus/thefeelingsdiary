#!/usr/bin/env node
/**
 * Корпусная статистика длин и валидация порогов (TFD-1.15).
 *
 * Считает распределение длин текстов (p50/p90/p99, бакеты ≤50/51–200/201–650/>650),
 * символов на токен «нашим» токенизатором (T0 `textTokens`) и проверяет пороги
 * ADR-002: «модель — от 60 символов» и `cap = 2800`.
 *
 * Источники корпуса (ровно один):
 *   --corpus <dir>   каталог с Telegram HTML-экспортами (`ChatExport_*\/messages*.html`);
 *   --legacy <file>  JSON старых записей дневника (`content` — строка RawDraft).
 *
 * Режимы:
 *   (по умолчанию)   напечатать markdown-таблицу в stdout;
 *   --write <file>   записать таблицу в файл (например, docs/METRICS.md);
 *   --check          детерминизм на встроенной фикстуре + наличие таблицы в docs/METRICS.md
 *                    (в CI нет приватного корпуса — пересчёт не выполняется).
 *
 * 0 сетевых запросов: только `node:fs`. Детерминизм: файлы читаются в
 * отсортированном порядке, перцентили — nearest-rank, длины — code points.
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** @typedef {{ p50: number, p90: number, p99: number }} Percentiles */
/** @typedef {{ le50: number, b51_200: number, b201_650: number, gt650: number }} Buckets */
/** @typedef {{ count: number, share: number }} Share */
/**
 * @typedef {object} Stats
 * @property {number} count
 * @property {Percentiles} percentiles
 * @property {number} min
 * @property {number} max
 * @property {number} mean
 * @property {Buckets} buckets
 * @property {number} totalChars
 * @property {number} totalTokens
 * @property {number} charsPerToken
 * @property {Share} below60
 * @property {Share} above2800
 */

/** Порог «модель от 60 символов» и cap обрезки (docs/ADR-002-compute-ladder.md). */
export const MODEL_MIN_CHARS = 60;
export const CAP_CHARS = 2800;

/**
 * Зеркало `textTokens()` из `src/ml/rules/t0.ts`: нижний регистр, ё→е, только
 * буквы/цифры/дефис, деление по пробелам. Один источник правды — код T0; здесь
 * копия намеренная (скрипт на `.mjs` не импортирует TS), расхождение ловит тест.
 *
 * @param {string} text
 * @returns {string[]}
 */
export function tokenize(text) {
  return text
    .toLowerCase()
    .replaceAll('ё', 'е')
    .trim()
    .replace(/[^a-zа-я0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token !== '');
}

/**
 * Достаёт plaintext сообщения из `RawDraft`-подобной строки HTML Telegram:
 * `<br>` → `\n`, теги удаляются, entities декодируются. `&amp;` — последним,
 * чтобы не раскодировать `&amp;lt;` в `<`.
 *
 * @param {string} raw
 * @returns {string}
 */
function decodeHtml(raw) {
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

/**
 * Извлекает тексты сообщений из одного Telegram `messages*.html`.
 * Сервисные сообщения (`class="message service"`) пропускаются; сообщения без
 * непустого `<div class="text">` (медиа без подписи) — тоже.
 *
 * @param {string} html
 * @returns {string[]}
 */
export function extractMessageTexts(html) {
  const texts = [];
  // Каждое сообщение начинается с `<div class="message ..."`; режем по маркеру.
  const blocks = html.split(/<div class="message\b/).slice(1);
  for (const block of blocks) {
    const quote = block.indexOf('"');
    const className = quote === -1 ? '' : block.slice(0, quote);
    if (className.includes('service')) continue;
    const match = block.match(/<div class="text[^"]*">([\s\S]*?)<\/div>/);
    if (match === null) continue;
    const text = decodeHtml(match[1]);
    if (text !== '') texts.push(text);
  }
  return texts;
}

/**
 * Считает статистику длин и токенов по набору текстов. Детерминирована:
 * перцентили — nearest-rank (`sorted[ceil(p/100 * n) - 1]`), без интерполяции.
 *
 * @param {readonly string[]} texts
 * @returns {Stats}
 */
export function computeStats(texts) {
  if (texts.length === 0) throw new Error('пустой корпус: нет текстов для статистики');

  const lengths = new Array(texts.length);
  let totalChars = 0;
  let totalTokens = 0;

  for (let index = 0; index < texts.length; index += 1) {
    const text = texts[index];
    const chars = [...text].length; // code points: эмодзи и кириллица считаются честно
    lengths[index] = chars;
    totalChars += chars;
    totalTokens += tokenize(text).length;
  }

  const sorted = [...lengths].sort((left, right) => left - right);
  const count = sorted.length;
  const percentile = (percent) => {
    const rank = Math.ceil((percent / 100) * count);
    const position = Math.min(count - 1, Math.max(0, rank - 1));
    return sorted[position];
  };

  const buckets = { le50: 0, b51_200: 0, b201_650: 0, gt650: 0 };
  let below60 = 0;
  let above2800 = 0;

  for (const length of lengths) {
    if (length <= 50) buckets.le50 += 1;
    else if (length <= 200) buckets.b51_200 += 1;
    else if (length <= 650) buckets.b201_650 += 1;
    else buckets.gt650 += 1;
    if (length < MODEL_MIN_CHARS) below60 += 1;
    if (length > CAP_CHARS) above2800 += 1;
  }

  const total = lengths.reduce((sum, value) => sum + value, 0);

  return {
    count,
    percentiles: { p50: percentile(50), p90: percentile(90), p99: percentile(99) },
    min: sorted[0],
    max: sorted[count - 1],
    mean: total / count,
    buckets,
    totalChars,
    totalTokens,
    charsPerToken: totalTokens === 0 ? 0 : totalChars / totalTokens,
    below60: { count: below60, share: below60 / count },
    above2800: { count: above2800, share: above2800 / count },
  };
}

/**
 * Целое с разделителем тысяч (пробел) — детерминированно, без зависимости от ICU.
 *
 * @param {number} value
 * @returns {string}
 */
function formatInt(value) {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/**
 * Рендерит markdown-таблицу замеров и вердикт по порогам ADR-002.
 *
 * @param {Stats} stats
 * @param {{ source: string }} meta
 * @returns {string}
 */
export function renderMarkdown(stats, meta) {
  const percent = (value) => `${(value * 100).toFixed(1)} %`;
  const lines = [
    '# METRICS — корпусная статистика и пороги (TFD-1.15)',
    '',
    'Детерминированный локальный замер: 0 сетевых запросов, данные не покидают устройство.',
    'В репозиторий попадают только агрегаты, не тексты.',
    '',
    `> Источник корпуса: ${meta.source}`,
    '>',
    '> Генерируется командой `node scripts/metrics.mjs --write docs/METRICS.md`.',
    '',
    '## Распределение длин',
    '',
    'Длина — в **символах (code points)** по plaintext записи, проценты — nearest-rank.',
    '',
    '| Метрика | Значение |',
    '|---|---:|',
    `| Записей | ${formatInt(stats.count)} |`,
    `| min | ${formatInt(stats.min)} |`,
    `| p50 | ${formatInt(stats.percentiles.p50)} |`,
    `| p90 | ${formatInt(stats.percentiles.p90)} |`,
    `| p99 | ${formatInt(stats.percentiles.p99)} |`,
    `| max | ${formatInt(stats.max)} |`,
    `| среднее | ${formatInt(stats.mean)} |`,
    '',
    '### Бакеты длины (ADR-002)',
    '',
    '| Бакет, символов | Записей | Доля |',
    '|---|---:|---:|',
    `| ≤50 | ${formatInt(stats.buckets.le50)} | ${percent(stats.buckets.le50 / stats.count)} |`,
    `| 51–200 | ${formatInt(stats.buckets.b51_200)} | ${percent(stats.buckets.b51_200 / stats.count)} |`,
    `| 201–650 | ${formatInt(stats.buckets.b201_650)} | ${percent(stats.buckets.b201_650 / stats.count)} |`,
    `| >650 | ${formatInt(stats.buckets.gt650)} | ${percent(stats.buckets.gt650 / stats.count)} |`,
    '',
    '## Токенизация',
    '',
    '«Наш токенизатор» — T0-токенизация (`textTokens`: нижний регистр, ё→е,',
    'буквы/цифры/дефис). WordPiece-замер (ADR-002: 5.00–5.67 симв/токен для',
    '`rubert-tiny2`) воспроизводится отдельно в TFD-2.1/2.5, когда в дереве',
    'появится `transformers.js` и `vocab.txt`.',
    '',
    '| Метрика | Значение |',
    '|---|---:|',
    `| Символов всего | ${formatInt(stats.totalChars)} |`,
    `| Токенов всего | ${formatInt(stats.totalTokens)} |`,
    `| Символов на токен | ${stats.charsPerToken.toFixed(2)} |`,
    '',
    '## Пороги (ADR-002)',
    '',
    '| Порог | Значение | Корпус | Вердикт |',
    '|---|---:|---|---|',
    `| «Модель от ${MODEL_MIN_CHARS} символов» | ${MODEL_MIN_CHARS} | короче ${MODEL_MIN_CHARS}: ${formatInt(stats.below60.count)} (${percent(stats.below60.share)}) | ${verdictModel(stats)} |`,
    `| Cap обрезки | ${CAP_CHARS} | длиннее ${CAP_CHARS}: ${formatInt(stats.above2800.count)} (${percent(stats.above2800.share)}) | ${verdictCap(stats)} |`,
    '',
    'Корпус — Telegram-чаты (лимит сообщения 4096 символов). Cap 2800 — граница 512',
    'WordPiece-токенов модели (T1/T2, ADR-002); на реальном корпусе дневника порог',
    'перепроверяется тем же скриптом через `--legacy`.',
    '',
    '## Метод воспроизведения',
    '',
    '```bash',
    '# Telegram HTML-экспорты (вне этого репозитория, приватные):',
    'node scripts/metrics.mjs --corpus ~/Repositories/telegram-chat-analysis/data/raw --write docs/METRICS.md',
    '',
    '# либо legacy-JSON дневника (localStorage["entries"]):',
    'node scripts/metrics.mjs --legacy path/to/entries.json --write docs/METRICS.md',
    '```',
    '',
    'Детерминизм: файлы читаются в отсортированном порядке, перцентили — nearest-rank,',
    'длины — code points (`[...text].length`). Проверка: `make metrics-check`.',
    '',
  ];
  return lines.join('\n');
}

/**
 * Вердикт по порогу «модель от 60 символов».
 *
 * @param {Stats} stats
 * @returns {string}
 */
function verdictModel(stats) {
  return stats.below60.share >= 0.5
    ? 'подтверждён: больше половины корпуса короче 60 → T0, модель запускается на меньшей части'
    : 'проверить: меньше половины короче 60 → модель запускалась бы часто, порог пересмотреть';
}

/**
 * Вердикт по cap обрезки (2800 символов).
 *
 * @param {Stats} stats
 * @returns {string}
 */
function verdictCap(stats) {
  if (stats.above2800.count === 0) {
    return 'подтверждён: ни одна запись не длиннее 2800, обрезка не срабатывает';
  }
  const share = `${(stats.above2800.share * 100).toFixed(1)} %`;
  if (stats.above2800.share <= 0.05) {
    return `подтверждён: длиннее 2800 лишь ${share} (max ${formatInt(stats.max)}) — штатная обрезка «начало+конец», данные сохраняются`;
  }
  return `изменить: ${share} записей длиннее 2800 (max ${formatInt(stats.max)}) — поднять cap`;
}

/**
 * Загружает тексты из каталога Telegram HTML-экспортов (`ChatExport_*\/messages*.html`).
 *
 * @param {string} dir
 * @returns {string[]}
 */
function loadHtmlCorpus(dir) {
  if (!existsSync(dir)) throw new Error(`корпус не найден: ${dir}`);
  const texts = [];
  const chats = readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('ChatExport'))
    .map((entry) => entry.name)
    .sort();
  for (const chat of chats) {
    const chatDir = join(dir, chat);
    const files = readdirSync(chatDir)
      .filter((file) => /^messages\d*\.html$/.test(file))
      .sort();
    for (const file of files) {
      texts.push(...extractMessageTexts(readFileSync(join(chatDir, file), 'utf8')));
    }
  }
  return texts;
}

/**
 * Загружает plaintext записей из legacy-JSON (`content` — строка RawDraft).
 *
 * @param {string} file
 * @returns {string[]}
 */
function loadLegacyCorpus(file) {
  if (!existsSync(file)) throw new Error(`корпус не найден: ${file}`);
  const payload = JSON.parse(readFileSync(file, 'utf8'));
  const entries = Array.isArray(payload) ? payload : (payload.entries ?? []);
  const texts = [];
  for (const entry of entries) {
    if (typeof entry?.content !== 'string') continue;
    const raw = JSON.parse(entry.content);
    const plaintext = (raw.blocks ?? [])
      .map((block) => block.text ?? '')
      .join('\n')
      .trim();
    if (plaintext !== '') texts.push(plaintext);
  }
  return texts;
}

/**
 * @param {{ corpus?: string, legacy?: string }} args
 * @returns {{ texts: string[], source: string }}
 */
function loadCorpus(args) {
  if (typeof args.corpus === 'string') {
    return {
      texts: loadHtmlCorpus(args.corpus),
      source: `Telegram HTML-экспорты: \`${args.corpus}\``,
    };
  }
  if (typeof args.legacy === 'string') {
    return {
      texts: loadLegacyCorpus(args.legacy),
      source: `Legacy JSON дневника: \`${args.legacy}\``,
    };
  }
  throw new Error('укажите --corpus <dir> или --legacy <file.json>');
}

/**
 * Разбирает аргументы CLI (поддерживает и `--flag value`, и `--flag=value`).
 *
 * @param {string[]} argv
 * @returns {{ corpus?: string, legacy?: string, write?: string, check: boolean }}
 */
function parseArgs(argv) {
  const args = { corpus: undefined, legacy: undefined, write: undefined, check: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--check') args.check = true;
    else if (arg === '--corpus') {
      args.corpus = argv[index + 1];
      index += 1;
    } else if (arg === '--legacy') {
      args.legacy = argv[index + 1];
      index += 1;
    } else if (arg === '--write') {
      args.write = argv[index + 1];
      index += 1;
    } else if (arg.startsWith('--corpus=')) args.corpus = arg.slice('--corpus='.length);
    else if (arg.startsWith('--legacy=')) args.legacy = arg.slice('--legacy='.length);
    else if (arg.startsWith('--write=')) args.write = arg.slice('--write='.length);
    else throw new Error(`неизвестный аргумент: ${arg}`);
  }
  return args;
}

/**
 * Режим `--check` (CI, без приватного корпуса): детерминизм на встроенной
 * фикстуре + наличие обязательных разделов в docs/METRICS.md.
 */
function runCheck() {
  const problems = [];
  const fixture = [
    'Привет',
    'Это более длинный текст для проверки метрик',
    'коротко',
    'а'.repeat(700),
  ];
  if (JSON.stringify(computeStats(fixture)) !== JSON.stringify(computeStats(fixture))) {
    problems.push('computeStats недетерминирован на фикстуре');
  }

  const html =
    '<div class="message service" id="message-1"><div class="body details">дата</div></div>' +
    '<div class="message default clearfix" id="message1"><div class="text">Привет<br>мир &amp; друзья</div></div>';
  const extracted = extractMessageTexts(html);
  if (extracted.length !== 1 || extracted[0] !== 'Привет\nмир & друзья') {
    problems.push('extractMessageTexts сломан на фикстуре');
  }

  const metricsFile = 'docs/METRICS.md';
  if (!existsSync(metricsFile)) {
    problems.push(`${metricsFile} отсутствует (нужен make metrics)`);
  } else {
    const markdown = readFileSync(metricsFile, 'utf8');
    for (const needle of ['p50', 'p90', 'p99', 'Символов на токен', '≤50', '2800']) {
      if (!markdown.includes(needle)) problems.push(`${metricsFile} не содержит «${needle}»`);
    }
  }

  if (problems.length > 0) {
    console.error('\n✗ Метрики не выполнены:');
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log('✓ metrics: детерминизм скрипта и docs/METRICS.md в порядке');
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.check) {
    runCheck();
    return;
  }
  const { texts, source } = loadCorpus(args);
  const stats = computeStats(texts);
  const markdown = renderMarkdown(stats, { source });
  if (typeof args.write === 'string') {
    writeFileSync(args.write, markdown);
    console.log(`✓ записано: ${args.write} (${formatInt(stats.count)} текстов)`);
  } else {
    process.stdout.write(markdown);
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
