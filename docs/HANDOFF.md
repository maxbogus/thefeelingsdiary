# HANDOFF — The Feelings Diary

Обновлено: 2026-12-07. Проект: TaskHub `thefeelingsdiary`.

## Где мы

Фаза 0 закрыта. Фаза 1: MVP собирается и работает локально — редактор, список по
месяцам, настроения, IndexedDB и миграция старого дневника. Типографика и каркас
экрана повторяют исходный сайт (TFD-1.17).

Закрыты (архивированы в TaskHub): `TFD-0.1`, `TFD-0.2`, `TFD-0.3`, `TFD-1.1`,
`TFD-1.2`, `TFD-1.3`, `TFD-1.4`, `TFD-1.5`, `TFD-1.6`, `TFD-1.16`, `TFD-1.17`.

## Что сделано в этой итерации

| Задача | Итог |
| --- | --- |
| `TFD-1.3` | IndexedDB `tfd` v1: `entries` (keyPath `id`, индексы `createdAt`, `mood`) + `meta`; репозиторий CRUD/батч; `QuotaExceededError` → `StorageQuotaError` с сообщением, `persist()`/`estimate()` |
| `TFD-1.4` | Конвертер `Draft → TipTap` с побайтовой сверкой plaintext, dry-run план, идемпотентность по `legacyId\|legacyCreated`, бэкап сырой строки, откат; 6 golden-фикстур |
| `TFD-1.16` | Импорт legacy-JSON из буфера и файла, баннер «вы на другом origin» |
| `TFD-1.5` | TipTap 3.35.1 в ленивом чанке: тулбар (B/I/U/code, H1–H6, цитата, codeBlock, списки, undo/redo), Placeholder, CharacterCount, автосейв 500 мс |
| `TFD-1.6` | Месячная группировка по локальной дате, карточки, пикер настроения (3 состояния), создание записи одним касанием, удаление с подтверждением |
| `TFD-1.17` | Типографика старого сайта 1:1 (`--type-*`: h1 96/112 300, p 14/24, месяц 20/24 800 `rgba(70,70,70,.3)`, дата 12/24 Roboto `#B8BCC2`), локальные `@fontsource` 5.3.0 (14 woff2, 188 КиБ в сборке), шапка 56px `#F6F6F6`, чёрный FAB 56px, строки списка с hover `#F6F6F6`, редактор в стиле `headerRow`/`mainRow`; контракт — `make styles-check` |
| гигиена | `make bundle-check`: первый экран ≤ 150 КиБ gzip; `make styles-check`: шкала + 0 cross-origin шрифтов |

Проверено на Node 24.22: `yarn lint` (ESLint 10 strictTypeChecked) — чисто,
`yarn type-check` — чисто, `yarn test` — **121 тест в 14 файлах**,
`yarn build` — **102.4 КиБ gzip** первый экран (редактор 126.6 КиБ отдельным
ленивым чанком), CSS 14.09 КБ raw / 3.20 КБ gzip, 14 woff2 на 188 КиБ,
`make bundle-check` — запас 47.6 КиБ, `make styles-check` — зелёный.

Коммиты этой итерации: `ceb1f9e` (ADR-004 + SPEC), `43e394e` (зависимости),
`3fe29ca` (хранилище), `9469cae` (конвертер миграции), `ac66fca` (экран
миграции и импорт), `1636a24` (редактор, список, настроения), `add09c6`
(бюджет бандла), `feat(ui): port legacy typography and layout with local fonts`
(TFD-1.17).

## Принятые решения (ADR-004)

1. **Деплой только на тот же origin** `https://thefeelingsdiary.ru` (nginx).
   `localStorage` привязан к `scheme://host:port`: GH Pages без CNAME, `http://`
   или `www.` = потеря доступа к старым записям. TLS-сертификат прода **истёк**
   (проверено 2026-12-06) — починить до выкатки.
2. **`localStorage["entries"]` только читается.** Бэкап сырой строки в
   `meta.legacyBackup`, dry-run до записи, откат одной кнопкой, ключ не удаляется.
3. **Формат legacy уточнён по бандлу** (важно для будущих правок):
   `color` — `red|green|yellow` (не `Good/Terrible/Normal`), `content` — строка
   JSON, `created` — `Date.toString()` с локализованным хвостом, `id` — число и
   переиспользуется.
4. **Стек не меняем**: React 19 + TS strict + zod 4.6.7 на границах + `idb`
   8.0.4. Svelte 5 / Astro 7 рассмотрены и отклонены (`@tiptap/svelte` не
   существует, Astro — для контентных сайтов, экономия ~30 КБ не окупает
   переписывание).

## Следующий шаг

1. **`TFD-1.7`** — поиск по title + plaintext (регистронезависимый, ё/е,
   подсветка, бенч p95 на 2 000 записях).
2. **`TFD-1.8`** — бэкап: JSON-экспорт/импорт, Markdown, печать PDF (нужен для
   безопасного откат-деплоя, см. `docs/MIGRATION.md` §4).
3. **`TFD-1.9`** — приватность: CSP (`default-src 'self'; script-src 'self'
   'wasm-unsafe-eval'; connect-src 'self'`) и тест «0 cross-origin». Локальные
   шрифты уже закрыты в `TFD-1.17`.
4. **`TFD-1.10`/`TFD-1.14`** — PWA-офлайн и выкатка на тот же origin.

## Инварианты (не нарушать)

1. Данные только локально: ни одной сетевой записи, ни одного third-party
   скрипта. Тест «0 cross-origin» — блокирующий.
2. ML — подсказка: не перезаписывает выбор пользователя, отключается.
3. `localStorage["entries"]` не удаляется и не перезаписывается.
4. Node 24, не 25 (иначе Vitest + jsdom теряют `localStorage`).
5. Веса моделей не коммитятся; лицензия и sha256 — в `docs/MODELS.md`.
6. Первый экран ≤ 150 КиБ gzip (`make bundle-check`); редактор и ML — ленивые
   чанки.
7. Типографика — контракт: `make styles-check` (шкала legacy 1:1 + локальные
   woff2, 0 сторонних origin). Числа меняются только вместе с гейтом и
   `docs/SPEC.md` §5.1.
