#!/usr/bin/env node
/**
 * Golden-check: сверяет константы-инварианты в коде с `docs/GOLDEN-RULES.md`.
 *
 * Как `scripts/check-styles.mjs`, но для ML-порогов: документ и код не должны
 * расходиться. Меняете порог — обновите `docs/GOLDEN-RULES.md` и этот гейт.
 *
 * 0 сетевых запросов: только `node:fs`.
 */

import { existsSync, readFileSync } from 'node:fs';

const DOC = 'docs/GOLDEN-RULES.md';

/** @param {string} file @param {RegExp} re @returns {string|null} */
function grab(file, re) {
  if (!existsSync(file)) return null;
  const match = re.exec(readFileSync(file, 'utf8'));
  return match ? (match[1] ?? null) : null;
}

const problems = [];

if (!existsSync(DOC)) {
  problems.push('docs/GOLDEN-RULES.md отсутствует');
} else {
  const doc = readFileSync(DOC, 'utf8');
  for (const needle of ['0.12', '0.70', '0.75', '60', '2800', '80', '250', 'pymorphy']) {
    if (!doc.includes(needle)) problems.push(`GOLDEN-RULES.md не упоминает «${needle}»`);
  }
}

/** @type {Array<{name: string, file: string, re: RegExp, expected: string}>} */
const checks = [
  { name: 'θ_hi', file: 'src/ml/rules/t0.ts', re: /hi:\s*([0-9.]+)/, expected: '0.12' },
  { name: 'θ_lo', file: 'src/ml/rules/t0.ts', re: /lo:\s*(-?[0-9.]+)/, expected: '-0.12' },
  {
    name: 'MIN_AGREEMENT',
    file: 'src/ml/rules/calibration.ts',
    re: /MIN_AGREEMENT\s*=\s*([0-9.]+)/,
    expected: '0.7',
  },
  {
    name: 'MIN_LABELED',
    file: 'src/ml/rules/calibration.ts',
    re: /MIN_LABELED\s*=\s*(\d+)/,
    expected: '20',
  },
  {
    name: 'MODEL_MIN_CHARS',
    file: 'scripts/metrics.mjs',
    re: /MODEL_MIN_CHARS\s*=\s*(\d+)/,
    expected: '60',
  },
  {
    name: 'CAP_CHARS',
    file: 'scripts/metrics.mjs',
    re: /CAP_CHARS\s*=\s*(\d+)/,
    expected: '2800',
  },
  {
    name: 'GATE_THRESHOLD',
    file: 'scripts/ml_eval.py',
    re: /GATE_THRESHOLD\s*=\s*([0-9.]+)/,
    expected: '0.75',
  },
  {
    name: 'MATMUL_FAST_MS',
    file: 'src/ml/probe.ts',
    re: /MATMUL_FAST_MS\s*=\s*(\d+)/,
    expected: '80',
  },
  {
    name: 'MATMUL_SLOW_MS',
    file: 'src/ml/probe.ts',
    re: /MATMUL_SLOW_MS\s*=\s*(\d+)/,
    expected: '250',
  },
  {
    name: 'LOW_MEMORY_GIB',
    file: 'src/ml/probe.ts',
    re: /LOW_MEMORY_GIB\s*=\s*(\d+)/,
    expected: '4',
  },
  { name: 'FEW_CORES', file: 'src/ml/probe.ts', re: /FEW_CORES\s*=\s*(\d+)/, expected: '4' },
];

for (const check of checks) {
  const found = grab(check.file, check.re);
  if (found === null) problems.push(`${check.file}: не найдена константа ${check.name}`);
  else if (Number(found) !== Number(check.expected)) {
    problems.push(`${check.name} = ${found}, ожидалось ${check.expected} (${check.file})`);
  }
}

// GOLDEN_HARD: число кейсов (fixture), порог и запас (тест) должны совпадать с доком.
const GOLDEN_FIXTURE = 'src/ml/rules/__fixtures__/golden-hard.ts';
const GOLDEN_TEST = 'src/ml/rules/golden-hard.test.ts';
if (existsSync(GOLDEN_FIXTURE) && existsSync(GOLDEN_TEST) && existsSync(DOC)) {
  const fixtureSrc = readFileSync(GOLDEN_FIXTURE, 'utf8');
  const testSrc = readFileSync(GOLDEN_TEST, 'utf8');
  const docSrc = readFileSync(DOC, 'utf8');
  // Счёт по `mood: '` устойчив к переносу объектов на несколько строк (Prettier).
  const count = (fixtureSrc.match(/mood: '/g) ?? []).length;
  const threshold = /toBeGreaterThanOrEqual\(([0-9.]+)\)/.exec(testSrc)?.[1] ?? null;
  const missAllowance = /toBeLessThanOrEqual\((\d+)\)/.exec(testSrc)?.[1] ?? null;
  if (count > 0 && !docSrc.includes(`${count} хард-кейс`)) {
    problems.push(`GOLDEN-RULES.md: ${count} хард-кейсов из fixture не совпадают с доком`);
  }
  if (threshold !== null && !docSrc.includes(`≥ ${threshold}`)) {
    problems.push(`GOLDEN-RULES.md: порог GOLDEN_HARD ≥ ${threshold} не совпадает с тестом`);
  }
  if (missAllowance !== null && !docSrc.includes(`≤ ${missAllowance} промах`)) {
    problems.push(
      `GOLDEN-RULES.md: запас GOLDEN_HARD ≤ ${missAllowance} промаха не совпадает с тестом`,
    );
  }
}

// SYNTHETIC_GOLDEN: число кейсов (fixture) и порог accuracy (тест) должны быть в доке.
const SYNTH_FIXTURE = 'src/ml/rules/__fixtures__/synthetic-golden.ts';
const SYNTH_TEST = 'src/ml/rules/synthetic-golden.test.ts';
if (existsSync(SYNTH_FIXTURE) && existsSync(SYNTH_TEST) && existsSync(DOC)) {
  const fixtureSrc = readFileSync(SYNTH_FIXTURE, 'utf8');
  const testSrc = readFileSync(SYNTH_TEST, 'utf8');
  const docSrc = readFileSync(DOC, 'utf8');
  const count = (fixtureSrc.match(/mood: '/g) ?? []).length;
  if (count > 0 && !docSrc.includes(`${count} синтетических`)) {
    problems.push(`GOLDEN-RULES.md: ${count} синтетических кейсов не совпадают с доком`);
  }
  if (!testSrc.includes('0.85') || !docSrc.includes('≥ 0.85')) {
    problems.push('GOLDEN-RULES.md: порог synthetic-golden (accuracy ≥ 0.85) не отражён в доке');
  }
}

if (problems.length > 0) {
  console.error('✗ golden-check: инварианты разошлись:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log('✓ golden-check: ML-инварианты совпадают с docs/GOLDEN-RULES.md');
