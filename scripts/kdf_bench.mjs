#!/usr/bin/env node
/**
 * Бенч KDF: PBKDF2 (WebCrypto) vs Argon2id (hash-wasm) — TFD-3.7, ADR-003.
 *
 * ADR-003 задаёт дефолт PBKDF2 в WebCrypto (0 КиБ, без worker) и кандидата
 * Argon2id через hash-wasm 4.13 (MIT, memory-hard, ~десятки-сотни КБ wasm,
 * только в worker). Задача — замерить стоимость и решить «дефолт + опция».
 *
 * Метрики: время одной деривации (медиана/p95 за N прогонов), дизайн-память
 * (Argon2 memorySize), размер пакета hash-wasm (wasm инлайнится в JS).
 * Порог из AC: при отсутствии измеримого выигрыша Argon2id не включаем.
 *
 * Запуск: `node scripts/kdf_bench.mjs` (или `make kdf-bench`).
 */

import { argon2id } from 'hash-wasm';
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';

const PASSWORD = 'correct horse battery staple';
const SALT = new Uint8Array(16).fill(1);
const RUNS = 5;
const enc = new TextEncoder();

function stats(samples) {
  const s = [...samples].sort((a, b) => a - b);
  const at = (p) => s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0;
  return { median: at(0.5), p95: at(0.95), min: s[0] ?? 0, max: s[s.length - 1] ?? 0 };
}

async function timeIt(fn) {
  const started = performance.now();
  await fn();
  return performance.now() - started;
}

async function benchPbkdf2(iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(PASSWORD), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const samples = [];
  for (let run = 0; run < RUNS; run += 1) {
    samples.push(
      await timeIt(() =>
        crypto.subtle.deriveBits(
          {
            name: 'PBKDF2',
            salt: enc.encode('tfd-kdf-salt'),
            iterations,
            hash: 'SHA-256',
          },
          key,
          256,
        ),
      ),
    );
  }
  return { algo: 'PBKDF2-SHA256', iterations, memKiB: 0, ...stats(samples) };
}

async function benchArgon2(label, m, t, p) {
  const samples = [];
  for (let run = 0; run < RUNS; run += 1) {
    samples.push(
      await timeIt(() =>
        argon2id({
          password: PASSWORD,
          salt: SALT,
          parallelism: p,
          iterations: t,
          memorySize: m,
          hashLength: 32,
          outputType: 'binary',
        }),
      ),
    );
  }
  return { algo: label, iterations: t, memKiB: m, parallelism: p, ...stats(samples) };
}

/** Суммарный размер пакета hash-wasm (wasm инлайнится в JS — размер индикативный). */
function packageBytes() {
  try {
    const dir = 'node_modules/hash-wasm/dist';
    let total = 0;
    for (const file of readdirSync(dir)) {
      if (/\.(m?js|wasm)$/.test(file)) total += statSync(`${dir}/${file}`).size;
    }
    return total;
  } catch {
    return null;
  }
}

function fmt(value) {
  return typeof value === 'number' ? value.toFixed(1) : String(value);
}

async function main() {
  const pbkdf2 = [await benchPbkdf2(600_000), await benchPbkdf2(100_000)];
  const argon = [
    await benchArgon2('argon2id m=19MiB t=2 p=1', 19456, 2, 1),
    await benchArgon2('argon2id m=64MiB t=3 p=1', 65536, 3, 1),
    await benchArgon2('argon2id m=12MiB t=3 p=1', 12288, 3, 1),
  ];
  const hashWasmBytes = packageBytes();

  console.log(`[kdf-bench] runs=${String(RUNS)}`);
  console.log('\n— KDF стоимость (медиана / p95, мс) —');
  for (const row of [...pbkdf2, ...argon]) {
    console.log(
      `  ${row.algo.padEnd(26)} mem=${String(row.memKiB).padStart(6)}KiB  ${fmt(row.median).padStart(7)} / ${fmt(row.p95).padStart(7)}`,
    );
  }
  if (hashWasmBytes !== null) {
    console.log(`\n  hash-wasm dist (все алгоритмы): ${(hashWasmBytes / 1024).toFixed(1)} КиБ`);
  }
  console.log(
    '\nВывод: дефолт — PBKDF2 (WebCrypto, 0 КиБ, без worker). Argon2id — только опцией,\n' +
      'если стоимость приемлема; при отсутствии выигрыша wasm не грузится (ADR-003).',
  );

  const result = {
    generatedAt: new Date().toISOString(),
    runs: RUNS,
    pbkdf2,
    argon2: argon,
    hashWasmBytes,
  };
  if (process.env.BENCH_WRITE === '1') {
    mkdirSync('bench-results', { recursive: true });
    writeFileSync('bench-results/kdf.json', `${JSON.stringify(result, null, 2)}\n`);
    console.log('\n[kdf-bench] записано bench-results/kdf.json');
  }
}

await main();
