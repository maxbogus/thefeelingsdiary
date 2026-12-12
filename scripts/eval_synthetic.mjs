#!/usr/bin/env node
/**
 * Node-харнесс переоценки модели `mood` q8 на SYNTHETIC_GOLDEN (TFD-2.14).
 *
 * Грузит `models/mood/onnx/model_quantized.onnx` через `@huggingface/transformers`
 * (тот же путь, что и воркер: `pipeline('text-classification', 'mood', {device,dtype})`),
 * прогоняет 60 текстов сбалансированного синтетического эталона
 * (`src/ml/rules/__fixtures__/synthetic-golden.ts`), маппит метку классификатора в
 * настроение тем же правилом, что `src/ml/client.ts` (`pos/neg/neu`).
 *
 * Выход (в git не попадает, `bench-results/` и `eval-*` в .gitignore):
 *   - bench-results/eval-synthetic-preds.json — { sha256(text): mood|null }
 *   - eval-labels/synthetic-golden.jsonl      — { sha256, bucket, label, length }
 *
 * Затем оценка: `python3 scripts/ml_eval.py evaluate --labels ... --preds ...`.
 * 0 сетевых запросов: веса только локально (`allowRemoteModels=false`).
 *
 * Запуск: `node scripts/eval_synthetic.mjs`
 */

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { env, pipeline } from '@huggingface/transformers';

/** Корень репозитория = каталог над `scripts/`. */
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FIXTURE = `${ROOT}src/ml/rules/__fixtures__/synthetic-golden.ts`;
const PREDS_OUT = `${ROOT}bench-results/eval-synthetic-preds.json`;
const LABELS_OUT = `${ROOT}eval-labels/synthetic-golden.jsonl`;

/** Метки эталона (совпадает с `Mood` в entities/entry/schema). */
const LABELS = ['good', 'normal', 'terrible'];

/** Кол-во code points — как `[...text].length` в JS / `len(text)` в Python. */
function codePoints(text) {
  return [...text].length;
}

/** Бакет длины по границам ADR-002 (включительно), имена как в `ml_eval.py`. */
function bucketOf(length) {
  if (length <= 50) return '<=50';
  if (length <= 200) return '51-200';
  if (length <= 650) return '201-650';
  return '>650';
}

/** sha256 текста (hex) — тот же ключ, что `sha256_text` в `ml_eval.py`. */
function sha256(text) {
  return createHash('sha256').update(Buffer.from(text, 'utf-8')).digest('hex');
}

/**
 * Метка классификатора → настроение (`pos/neg/neu`), как `labelToMood` в
 * `src/ml/client.ts`. `null` — метка не распознана (в оценке будет пропуск).
 */
function labelToMood(label) {
  const normalized = String(label).toLowerCase();
  if (normalized.includes('pos')) return 'good';
  if (normalized.includes('neg')) return 'terrible';
  if (normalized.includes('neu')) return 'normal';
  return null;
}

/** Достаёт `{ text, mood }` из TS-фикстуры regex'ом (тексты — однострочные строки). */
function loadFixture() {
  const source = readFileSync(FIXTURE, 'utf-8');
  const pattern = /text:\s*'((?:[^'\\]|\\.)*)'\s*,\s*mood:\s*'(good|normal|terrible)'/gs;
  const samples = [];
  for (const match of source.matchAll(pattern)) {
    const text = match[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\');
    samples.push({ text, mood: match[2] });
  }
  if (samples.length !== 60) {
    throw new Error(`ожидалось 60 синтетических записей, извлечено ${samples.length}`);
  }
  return samples;
}

async function main() {
  const samples = loadFixture();
  const counts = Object.fromEntries(LABELS.map((label) => [label, 0]));
  for (const sample of samples) counts[sample.mood] += 1;

  // Локальные веса: только `models/`, никакой сети.
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = `${ROOT}models/`;
  env.useBrowserCache = false;

  console.info('[eval] гружу mood q8 через @huggingface/transformers…');
  const classifier = await pipeline('text-classification', 'mood', {
    device: 'cpu',
    dtype: 'q8',
    local_files_only: true,
  });

  const predictions = {};
  const labelRows = [];
  let covered = 0;
  const predicted = Object.fromEntries(LABELS.map((label) => [label, 0]));

  for (const sample of samples) {
    const key = sha256(sample.text);
    const length = codePoints(sample.text);
    labelRows.push({ sha256: key, bucket: bucketOf(length), label: sample.mood, length });

    const output = await classifier(sample.text);
    const items = Array.isArray(output) ? output.flat() : [output];
    const top = items.reduce(
      (best, item) => (best === null || item.score > best.score ? item : best),
      null,
    );
    const mood = top === null ? null : labelToMood(top.label);
    predictions[key] = mood;
    if (mood !== null) {
      covered += 1;
      predicted[mood] += 1;
    }
  }

  mkdirSync(dirname(PREDS_OUT), { recursive: true });
  mkdirSync(dirname(LABELS_OUT), { recursive: true });
  writeFileSync(PREDS_OUT, JSON.stringify(predictions, null, 2), 'utf-8');
  writeFileSync(LABELS_OUT, labelRows.map((row) => JSON.stringify(row)).join('\n') + '\n', 'utf-8');

  const dist = LABELS.map((label) => `${label} ${counts[label]}`).join(' · ');
  const predDist = LABELS.map((label) => `${label} ${predicted[label] ?? 0}`).join(' · ');
  console.info(`[eval] эталон: ${samples.length} (${dist})`);
  console.info(`[eval] покрытие: ${covered}/${samples.length}; предсказано: ${predDist}`);
  console.info(`[eval] preds → ${PREDS_OUT}`);
  console.info(`[eval] labels → ${LABELS_OUT}`);
}

main().catch((error) => {
  console.error('[eval] ошибка:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
