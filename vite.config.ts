import { copyFileSync, createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

/**
 * CSP (TFD-1.9, ADR-007) — только в сборке.
 *
 * В dev Vite вставляет inline-преамбулу React Refresh и держит HMR через
 * `ws://`, поэтому строгие `script-src 'self'`/`connect-src 'self'` сломали бы
 * dev-сервер. В прод-бандле все скрипты и стили — внешние файлы со своего
 * origin, и политика их не режет (SPEC §6: 0 сторонних запросов).
 *
 * Домены Яндекс.Метрики добавляются только когда на сборке задан
 * `VITE_YM_COUNTER_ID` (ADR-007): без счётчика CSP остаётся строго `'self'`,
 * а сам тег всё равно грузится лишь после согласия пользователя.
 */
const ANALYTICS_SCRIPT_HOSTS = ['https://mc.yandex.ru', 'https://yastatic.net'];
const ANALYTICS_CONNECT_HOSTS = ['https://mc.yandex.ru'];
const ANALYTICS_IMG_HOSTS = ['https://mc.yandex.ru'];

function buildCsp(analytics: boolean): string {
  // Скрипт Яндекс.Метрики (`tag.js`/`util.js`) вызывает `eval` — без
  // `'unsafe-eval'` браузер его блокирует. Разрешаем eval только в сборке со
  // счётчиком (analytics) вместе с доменами Метрики; без счётчика — строгая
  // политика, как раньше.
  const scriptSrc = [
    "'self'",
    "'wasm-unsafe-eval'",
    ...(analytics ? ["'unsafe-eval'", ...ANALYTICS_SCRIPT_HOSTS] : []),
  ];
  const connectSrc = ["'self'", ...(analytics ? ANALYTICS_CONNECT_HOSTS : [])];
  const imgSrc = ["'self'", 'data:', ...(analytics ? ANALYTICS_IMG_HOSTS : [])];
  return [
    "default-src 'self'",
    `script-src ${scriptSrc.join(' ')}`,
    `connect-src ${connectSrc.join(' ')}`,
    `img-src ${imgSrc.join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

function cspMeta(analytics: boolean): Plugin {
  const policy = buildCsp(analytics);
  return {
    name: 'tfd-csp-meta',
    apply: 'build',
    transformIndexHtml(html) {
      return {
        html,
        tags: [
          {
            tag: 'meta',
            attrs: { 'http-equiv': 'Content-Security-Policy', content: policy },
            injectTo: 'head-prepend',
          },
        ],
      };
    },
  };
}

/**
 * Верификация Google Search Console (ADR-007): статический meta-тег, не
 * трекает посетителей и не требует согласия. Инжектим только если задан
 * `VITE_GSC_VERIFICATION`; значения нет — тег не появляется.
 */
function searchConsoleMeta(verification: string): Plugin {
  return {
    name: 'tfd-gsc-meta',
    transformIndexHtml(html) {
      if (verification === '') return html;
      return {
        html,
        tags: [
          {
            tag: 'meta',
            attrs: { name: 'google-site-verification', content: verification },
            injectTo: 'head',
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

export default defineConfig(({ mode }) => {
  // Публичные переменные сборки (ADR-007). Пустой счётчик Метрики — аналитика
  // выключена целиком: без доменов в CSP и без баннера согласия.
  const env = loadEnv(mode, process.cwd(), '');
  const ymCounterId = (env.VITE_YM_COUNTER_ID ?? process.env.VITE_YM_COUNTER_ID ?? '').trim();
  const gscVerification = (
    env.VITE_GSC_VERIFICATION ??
    process.env.VITE_GSC_VERIFICATION ??
    ''
  ).trim();

  return {
    base: BASE_PATH,
    plugins: [
      react(),
      cspMeta(ymCounterId !== ''),
      searchConsoleMeta(gscVerification),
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
  };
});
