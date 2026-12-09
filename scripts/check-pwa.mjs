#!/usr/bin/env node
/**
 * Гейт PWA (TFD-1.10).
 *
 * Проверяет собранный `dist/`: манифест installable (обязательные поля + иконки
 * 192/512/maskable), наличие `sw.js`, `<link rel="manifest">` в `index.html` и
 * отсутствие inline `<script>` (иначе CSP `script-src 'self'` ломается).
 *
 * Выход с кодом 1 — гейт не пройден. Запуск: `make pwa-check`.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'dist';
const MANIFEST = join(DIST, 'manifest.webmanifest');
const SW = join(DIST, 'sw.js');
const INDEX = join(DIST, 'index.html');

const REQUIRED_FIELDS = ['name', 'short_name', 'start_url', 'scope', 'display'];
const INLINE_SCRIPT = /<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/i;

const problems = [];
const notes = [];

function fail(message) {
  problems.push(message);
}

function checkManifest() {
  if (!existsSync(MANIFEST)) {
    fail('dist/manifest.webmanifest отсутствует');
    return;
  }

  let manifest;
  try {
    manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  } catch {
    fail('dist/manifest.webmanifest не является корректным JSON');
    return;
  }

  for (const field of REQUIRED_FIELDS) {
    if (!manifest[field]) fail(`manifest: нет поля "${field}"`);
  }

  const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
  const sizes = new Set(icons.map((icon) => icon.sizes));
  if (!sizes.has('192x192')) fail('manifest: нет иконки 192x192');
  if (!sizes.has('512x512')) fail('manifest: нет иконки 512x512');
  if (!icons.some((icon) => icon.purpose === 'maskable')) fail('manifest: нет maskable-иконки');
  notes.push(`manifest: ${String(icons.length)} иконок, display=${String(manifest.display)}`);
}

function checkIndex() {
  if (!existsSync(INDEX)) {
    fail('dist/index.html отсутствует');
    return;
  }
  const html = readFileSync(INDEX, 'utf8');
  if (!/rel=["']manifest["']/.test(html)) fail('dist/index.html: нет <link rel="manifest">');
  if (INLINE_SCRIPT.test(html)) fail('dist/index.html: inline <script> без src (ломает CSP)');
}

function main() {
  if (!existsSync(DIST)) {
    notes.push('dist/ отсутствует — PWA не проверялась (make build)');
  } else {
    if (!existsSync(SW)) fail('dist/sw.js отсутствует (service worker не собран)');
    checkManifest();
    checkIndex();
  }

  for (const note of notes) console.log(`  · ${note}`);

  if (problems.length > 0) {
    console.error('\n✗ PWA не выполнена:');
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }

  console.log('\n✓ PWA: манифест installable, service worker и link rel=manifest на месте');
}

main();
