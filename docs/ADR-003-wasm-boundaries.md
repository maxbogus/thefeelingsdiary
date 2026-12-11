# ADR-003 — Границы WebAssembly и бюджет ассетов

Статус: принято (2026-12-06). Контекст: `docs/ADR-002`, задача `TFD-0.3`.

## Контекст

WebAssembly в проекте уже присутствует дважды: бэкенд `onnxruntime-web`
(ступень T1) и токенизаторы `transformers.js`. Вопрос не «подключить WASM», а
ограничить его, чтобы он не превратился в способ утроить бандл.

Локальных Rust/WASM-заготовок в дереве `~/Repositories` нет (0 `Cargo.toml`,
0 `*.wasm`), поэтому «донор под WASM» — только внешние пакеты с проверенной
лицензией.

## Решение: 4 кандидата, у каждого свой гейт

| Кандидат | Выигрыш | Цена | Решение |
|---|---|---|---|
| T1-инференс (`onnxruntime-web` 1.31.1, MIT) | работает без GPU | 0 | **да**, дефолт на CPU |
| `hash-wasm` 4.13.0 (MIT) — Argon2id | memory-hard KDF против PBKDF2 | ~40–120 КБ wasm, блокирует поток → только worker | **эксперимент** `TFD-3.7`: замер времени/памяти/размера; дефолт — PBKDF2 в WebCrypto (0 КБ) |
| `@sqlite.org/sqlite-wasm` 3.54 (Apache-2.0) + OPFS | FTS5, транзакции, масштаб | ~1 МБ wasm, sync-API только в worker | **эксперимент** `TFD-3.8`: 5 000 записей, порог p95 поиска < 20 мс; ожидание — не нужен |
| Rust-ядро для T0/трендов (wasm-pack) | быстрый проход по корпусу | toolchain + CI-матрица | **отклонено**; гейт: p95 T0 > 20 мс на 5 000 записей → открыть задачу |

## Бюджет и доставка

- Суммарный бюджет WASM-ассетов: **≤ 1.2 MiB gzip** для eager; тяжёлый
  ORT-рантайм (onnxruntime-web, ~6.5 MiB gzip) — **lazy, отдельным бюджетом
  ≤ 8 MiB gzip**, грузится только после согласия пользователя (TFD-2.4).
- Веса моделей отдаются **со своего origin** (`/models/…`, immutable cache);
  ORT-рантайм бандлится в `dist/assets` с **контент-хэшем в имени** (сброс кэша
  статики при смене версии) и грузится ленивым чанком воркера. Внешние CDN
  запрещены (`env.allowRemoteModels = false`, `wasmPaths` → свои ассеты).
- Политика кэша: Workbox `CacheFirst`, год, по хэшированному пути.
- Манифест `docs/MODELS.md`: `model_id`, `revision`, `dtype`, `sha256`, размер,
  лицензия — иначе «локально и проверяемо» недоказуемо.

## CSP

```
default-src 'self';
script-src 'self' 'wasm-unsafe-eval';
connect-src 'self';
img-src 'self' data:;
style-src 'self' 'unsafe-inline';
frame-ancestors 'none';
```

`'wasm-unsafe-eval'` нужен `onnxruntime-web`; `'unsafe-inline'` для стилей —
только если сборка Vite этого требует, иначе убираем (проверка в `TFD-3.6`).

## Ограничение платформы

Многопоточный WASM требует `Cross-Origin-Opener-Policy` и
`Cross-Origin-Embedder-Policy`. GitHub Pages не позволяет задавать заголовки,
поэтому там **single-thread**; если понадобятся threads — переезд на
Cloudflare Pages/Netlify с `_headers`.

## Лицензии (проверено в реестре)

`onnxruntime-web` MIT · `@huggingface/transformers` Apache-2.0 ·
`@sqlite.org/sqlite-wasm` Apache-2.0 · `hash-wasm` MIT · `argon2-browser` MIT ·
`idb-keyval` Apache-2.0 · `dexie` Apache-2.0 · `minisearch` MIT ·
`vite-plugin-pwa` MIT · `workbox-core` MIT · `@tiptap/*` MIT (Pro-расширения
платные — не берём) · `@fontsource/nunito` OFL-1.1.

## Следствия

- Никакой «оптимизации на Rust» до появления чисел из бенча.
- Эксперименты 3.7 и 3.8 заканчиваются решением с числами в `docs/METRICS.md`,
  а не «попробовали — вроде норм».
