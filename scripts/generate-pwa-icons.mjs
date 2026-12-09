#!/usr/bin/env node
/**
 * Генератор PWA-иконок (TFD-1.10).
 *
 * Рисует три «настроенческие» точки (green/yellow/red — цвета MoodPicker) на
 * белом фоне и пишет PNG вручную (zlib + CRC32), без нативных зависимостей
 * (sharp/canvas). Иконки коммитятся; скрипт нужен для перегенерации.
 *
 * Запуск: `node scripts/generate-pwa-icons.mjs` → public/pwa-*.png + favicon.svg
 */

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT_DIR = 'public';
const DOT_COLORS = [
  [0xa3, 0xd8, 0x4d], // good
  [0xe9, 0xc0, 0x56], // normal
  [0xf6, 0x6c, 0x63], // terrible
];

function crc32(buf) {
  let crc = ~0;
  for (let index = 0; index < buf.length; index += 1) {
    crc ^= buf[index];
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(size, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Рисует иконку: белый фон + три точки по центру. `padding` — доля отступа. */
function drawIcon(size, padding) {
  const pixels = Buffer.alloc(size * size * 4, 0);
  for (let index = 0; index < size * size; index += 1) {
    pixels[index * 4] = 255;
    pixels[index * 4 + 1] = 255;
    pixels[index * 4 + 2] = 255;
    pixels[index * 4 + 3] = 255;
  }

  const inner = size * (1 - padding * 2);
  const centerY = size / 2;
  const radius = inner * 0.16;
  const gap = inner * 0.02;
  const centers = [-1, 0, 1].map((offset) => size / 2 + offset * (2 * radius + gap));

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      for (let dot = 0; dot < centers.length; dot += 1) {
        const dx = x - centers[dot];
        const dy = y - centerY;
        if (dx * dx + dy * dy <= radius * radius) {
          const base = (y * size + x) * 4;
          pixels[base] = DOT_COLORS[dot][0];
          pixels[base + 1] = DOT_COLORS[dot][1];
          pixels[base + 2] = DOT_COLORS[dot][2];
          pixels[base + 3] = 255;
        }
      }
    }
  }
  return encodePng(size, pixels);
}

function faviconSvg() {
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">',
    '  <rect width="512" height="512" rx="96" fill="#ffffff"/>',
    '  <circle cx="128" cy="256" r="64" fill="#a3d84d"/>',
    '  <circle cx="256" cy="256" r="64" fill="#e9c056"/>',
    '  <circle cx="384" cy="256" r="64" fill="#f66c63"/>',
    '</svg>',
    '',
  ].join('\n');
}

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(join(OUT_DIR, 'pwa-192.png'), drawIcon(192, 0.06));
writeFileSync(join(OUT_DIR, 'pwa-512.png'), drawIcon(512, 0.06));
writeFileSync(join(OUT_DIR, 'pwa-maskable-512.png'), drawIcon(512, 0.14));
writeFileSync(join(OUT_DIR, 'favicon.svg'), faviconSvg(), 'utf8');
console.log('PWA-иконки записаны в', OUT_DIR);
