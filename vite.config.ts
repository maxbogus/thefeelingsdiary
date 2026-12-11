import { copyFileSync, createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

/**
 * CSP (TFD-1.9) — только в сборке.
 *
 * В dev Vite вставляет inline-преамбулу React Refresh и держит HMR через
 * `ws://`, поэтому строгие `script-src 'self'`/`connect-src 'self'` сломали бы
 * dev-сервер. В прод-бандле все скрипты и стили — внешние файлы со своего
 * origin, и политика их не режет (SPEC §6: 0 сторонних запросов).
 */
const CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "connect-src 'self'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

function cspMeta(): Plugin {
  return {
    name: 'tfd-csp-meta',
    apply: 'build',
    transformIndexHtml(html) {
      return {
        html,
        tags: [
          {
            tag: 'meta',
            attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP_POLICY },
            injectTo: 'head-prepend',
          },
        ],
      };
    },
  };
}

const MODEL_MIME: Readonly<Record<string, string>> = {
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.onnx': 'application/octet-stream',
};

/**
 * Dev-сервер отдаёт веса по `/models/...` (TFD-2.2): каталог `models/` лежит в
 * корне и в `.gitignore`, а не в `public/`, поэтому без middleware браузер
 * получил бы 404. В прод-сборке `/models/` отдаёт nginx.
 */
function serveModels(): Plugin {
  return {
    name: 'tfd-serve-models',
    apply: 'serve',
    configureServer(server) {
      const root = fileURLToPath(new URL('./models', import.meta.url));
      server.middlewares.use('/models', (req, res) => {
        const urlPath = decodeURIComponent((req.url ?? '').split('?')[0] ?? '');
        const target = normalize(join(root, urlPath));
        const inside = target === root || target.startsWith(`${root}${sep}`);
        // Отвечаем 404 сами: иначе Vite отдаст index.html (SPA-fallback) на
        // отсутствующий файл модели, и transformers.js получит HTML вместо 404.
        if (!inside || !existsSync(target) || !statSync(target).isFile()) {
          res.statusCode = 404;
          res.end('models: not found');
          return;
        }
        res.setHeader('Content-Type', MODEL_MIME[extname(target)] ?? 'application/octet-stream');
        res.setHeader('Content-Length', String(statSync(target).size));
        res.setHeader('Cache-Control', 'no-cache');
        createReadStream(target).pipe(res);
      });
    },
  };
}

/**
 * ORT-рантайм для бандла (TFD-2.4). `onnxruntime-web` закрыт `exports`-картой,
 * поэтому deep-`?url`-импорт невозможен: кладём `ort-wasm-…{wasm,mjs}` в
 * `src/ml/vendor/` (gitignored), откуда `ort-runtime.ts` импортирует их через
 * `?url` — Vite эмитит в dist с контент-хэшем (сброс кэша статики при изменении).
 * Копируем на старте dev/build, чтобы не зависеть от порядка make.
 */
const ORT_RUNTIME_FILES = [
  'ort-wasm-simd-threaded.asyncify.wasm',
  'ort-wasm-simd-threaded.asyncify.mjs',
];

function vendorOrtRuntime(): Plugin {
  const srcDir = fileURLToPath(new URL('./node_modules/onnxruntime-web/dist', import.meta.url));
  const dstDir = fileURLToPath(new URL('./src/ml/vendor', import.meta.url));
  const ensure = (): void => {
    mkdirSync(dstDir, { recursive: true });
    for (const file of ORT_RUNTIME_FILES) {
      const from = join(srcDir, file);
      const to = join(dstDir, file);
      if (!existsSync(from)) {
        throw new Error(`ORT runtime не найден: ${from}. Запустите yarn install.`);
      }
      if (existsSync(to) && statSync(to).size === statSync(from).size) continue;
      copyFileSync(from, to);
    }
  };
  return {
    name: 'tfd-vendor-ort-runtime',
    buildStart: () => {
      ensure();
    },
    configureServer: () => {
      ensure();
    },
  };
}

const BASE_PATH = process.env.VITE_BASE_PATH ?? '/';

export default defineConfig({
  base: BASE_PATH,
  plugins: [
    react(),
    cspMeta(),
    vendorOrtRuntime(),
    serveModels(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'The Feelings Diary',
        short_name: 'Feelings',
        description: 'Анонимный дневник чувств: записи и анализ остаются в браузере',
        lang: 'ru',
        theme_color: '#000000',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'pwa-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff,woff2}'],
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            urlPattern: /\/models\/.*/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'tfd-models',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
          {
            // ORT-рантайм в dist/assets с контент-хэшем в имени: кэшируем как
            // веса, чтобы анализ работал офлайн; при смене версии — новый URL.
            urlPattern: /\/assets\/.*\.wasm$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'tfd-ort-runtime',
              expiration: { maxEntries: 8, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    // Threaded ONNX-wasm требует SharedArrayBuffer → cross-origin isolation.
    // В проде эти заголовки ставит nginx (ADR-003); в dev — здесь, иначе модель
    // в dev молча спускается на T0. Только same-origin ресурсы, CORP не нужен.
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
    css: false,
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
