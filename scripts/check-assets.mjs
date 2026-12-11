#!/usr/bin/env node
/**
 * Проверка манифеста ассетов и бюджета WASM (TFD-0.3, ADR-003).
 *
 * Правила:
 *  1. Каждый пак в models.manifest.json обязан иметь id, modelId, revision,
 *     dtype, license и sha256 (64 hex-символа).
 *  2. Если файл весов присутствует локально (models/...), его sha256 должен
 *     совпасть с манифестом.
 *  3. В models/ не должно быть файлов, которых нет в манифесте.
 *  4. Суммарный gzip-размер *.wasm в dist/ не превышает budget.wasmGzipBytes.
 *
 * Выход с кодом 1 — «гейт не пройден»; никаких «предупреждений вместо ошибок».
 */

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const MANIFEST = 'models.manifest.json';
const MODELS_DIR = 'models';
const DIST_DIR = 'dist';
const SHA256 = /^[a-f0-9]{64}$/;

const problems = [];
const notes = [];

function fail(message) {
  problems.push(message);
}

function walk(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function readManifest() {
  if (!existsSync(MANIFEST)) {
    fail(`${MANIFEST} отсутствует`);
    return null;
  }
  try {
    return JSON.parse(readFileSync(MANIFEST, 'utf8'));
  } catch (error) {
    fail(`${MANIFEST} не является валидным JSON: ${String(error)}`);
    return null;
  }
}

function checkPacks(manifest) {
  const packs = Array.isArray(manifest.packs) ? manifest.packs : [];
  if (!Array.isArray(manifest.packs)) fail('manifest.packs должен быть массивом');

  const known = new Set();
  for (const [index, pack] of packs.entries()) {
    const where = `packs[${index}]`;
    for (const field of ['id', 'modelId', 'revision', 'dtype', 'license', 'sha256', 'file']) {
      const value = pack[field];
      if (typeof value !== 'string' || value.trim() === '') {
        fail(`${where}: поле "${field}" обязательно и должно быть строкой`);
      }
    }
    if (typeof pack.sha256 === 'string' && !SHA256.test(pack.sha256)) {
      fail(`${where} (${String(pack.id)}): sha256 должен быть 64 hex-символа`);
    }
    if (typeof pack.file === 'string' && pack.file !== '') {
      known.add(pack.file);
      const localPath = join(MODELS_DIR, pack.file);
      if (existsSync(localPath)) {
        const actual = sha256(localPath);
        if (actual !== pack.sha256) {
          fail(`${pack.file}: sha256 не совпадает с манифестом (${actual.slice(0, 12)}...)`);
        } else {
          notes.push(`${pack.file}: sha256 ok, ${(statSync(localPath).size / 1e6).toFixed(1)} МБ`);
        }
      } else {
        notes.push(`${pack.file}: локально отсутствует (проверен только манифест)`);
      }
    }
  }
  return known;
}

function checkOrphans(known) {
  for (const file of walk(MODELS_DIR)) {
    const relative = file.slice(MODELS_DIR.length + 1);
    if (relative === 'README.md') continue;
    if (!known.has(relative)) fail(`${file}: файла нет в манифесте — происхождение неизвестно`);
  }
}

function checkWasmBudget(manifest) {
  const budget = Number(manifest.budget?.wasmGzipBytes ?? 0);
  if (!Number.isFinite(budget) || budget <= 0) {
    fail('budget.wasmGzipBytes должен быть положительным числом');
    return;
  }
  const wasm = walk(DIST_DIR).filter((file) => file.endsWith('.wasm'));
  if (wasm.length === 0) {
    notes.push('dist/*.wasm не найдено — бюджет проверять не на чем (соберите проект)');
    return;
  }
  let total = 0;
  for (const file of wasm) {
    const gz = gzipSync(readFileSync(file), { level: 9 }).length;
    total += gz;
    notes.push(`${file}: ${(gz / 1024).toFixed(1)} КБ gzip`);
  }
  if (total > budget) {
    fail(
      `бюджет WASM превышен: ${(total / 1024).toFixed(1)} КБ gzip > ${(budget / 1024).toFixed(1)} КБ`,
    );
  } else {
    notes.push(`WASM gzip: ${(total / 1024).toFixed(1)} КБ из ${(budget / 1024).toFixed(1)} КБ`);
  }
}

function main() {
  const manifest = readManifest();
  if (manifest !== null) {
    const known = checkPacks(manifest);
    // Сопутствующие файлы пака (config/tokenizer) — не веса, но тоже с нашего
    // origin: перечислены в manifest.auxiliary, чтобы не считаться сиротами.
    for (const aux of Array.isArray(manifest.auxiliary) ? manifest.auxiliary : []) {
      if (typeof aux === 'string' && aux.trim() !== '') known.add(aux);
    }
    checkOrphans(known);
    checkWasmBudget(manifest);
  }

  for (const note of notes) console.log(`  · ${note}`);

  if (problems.length > 0) {
    console.error('\n✗ Проверка ассетов не пройдена:');
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }

  console.log('\n✓ Манифест ассетов и бюджет WASM в порядке');
}

main();
