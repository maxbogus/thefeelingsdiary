# HANDOFF — The Feelings Diary

Обновлено: 2026-12-11. Проект: TaskHub `thefeelingsdiary`.

## Где мы

Фаза 0 закрыта. Фаза 1: MVP собран, работает локально и выкатывается на GitHub
Pages (TFD-1.14) — редактор, список по месяцам, настроения, IndexedDB, миграция
старого дневника, бэкап (JSON/Markdown/PDF), PWA-офлайн, CSP, подсказка T0.
Типографика и каркас экрана повторяют исходный сайт (TFD-1.17).

Закрыты (архивированы в TaskHub): `TFD-0.1`, `TFD-0.2`, `TFD-0.3`, `TFD-1.1`,
`TFD-1.2`, `TFD-1.3`, `TFD-1.4`, `TFD-1.5`, `TFD-1.6`, `TFD-1.16`, `TFD-1.17`,
`TFD-1.18`.

## Что сделано в этой итерации

| Задача | Итог |
| --- | --- |
| `TFD-1.3` | IndexedDB `tfd` v1: `entries` (keyPath `id`, индексы `createdAt`, `mood`) + `meta`; репозиторий CRUD/батч; `QuotaExceededError` → `StorageQuotaError` с сообщением, `persist()`/`estimate()` |
| `TFD-1.4` | Конвертер `Draft → TipTap` с побайтовой сверкой plaintext, dry-run план, идемпотентность по `legacyId\|legacyCreated`, бэкап сырой строки, откат; 6 golden-фикстур |
| `TFD-1.16` | Импорт legacy-JSON из буфера и файла, баннер «вы на другом origin» |
| `TFD-1.5` | TipTap 3.35.1 в ленивом чанке: тулбар (B/I/U/code, H1–H6, цитата, codeBlock, списки, undo/redo), Placeholder, CharacterCount, автосейв 500 мс |
| `TFD-1.6` | Месячная группировка по локальной дате, карточки, пикер настроения (3 состояния), создание записи одним касанием, удаление с подтверждением |
| `TFD-1.17` | Типографика старого сайта 1:1 (`--type-*`: h1 96/112 300, p 14/24, месяц 20/24 800 `rgba(70,70,70,.3)`, дата 12/24 Roboto `#B8BCC2`), локальные `@fontsource` 5.3.0 (14 woff2, 188 КиБ в сборке), шапка 56px `#F6F6F6`, чёрный FAB 56px, строки списка с hover `#F6F6F6`, редактор в стиле `headerRow`/`mainRow`; контракт — `make styles-check` |
| `TFD-1.18` | Футер старого сайта: две полосы (статус справа + соц-строка `#F6F6F6`), ссылки VK и Alpha Function с иконками 32×32; ассеты перенесены с исходного сайта (`src/app/assets/`, см. README там же) |
| гигиена | `make bundle-check`: первый экран ≤ 150 КиБ gzip; `make styles-check`: шкала + 0 cross-origin шрифтов |

Проверено на Node 24.22: `yarn lint` (ESLint 10 strictTypeChecked) — чисто,
`yarn type-check` — чисто, `yarn test` — **122 теста в 14 файлах**,
`yarn build` — **103.8 КиБ gzip** первый экран (редактор 126.6 КиБ отдельным
ленивым чанком), CSS 14.40 КБ raw / 3.25 КБ gzip, 14 woff2 на 188 КиБ,
`make bundle-check` — запас 46.2 КиБ, `make styles-check` — зелёный.

Коммиты этой итерации: `ceb1f9e` (ADR-004 + SPEC), `43e394e` (зависимости),
`3fe29ca` (хранилище), `9469cae` (конвертер миграции), `ac66fca` (экран
миграции и импорт), `1636a24` (редактор, список, настроения), `add09c6`
(бюджет бандла), `83bef1a` (типографика и каркас старого сайта, TFD-1.17),
`feat(ui): add legacy footer with social links (TFD-1.18)`.

## Итерация: дизайн-ревью (2026-12-07)

Внешнее дизайн-ревью разобрано по коду: 8 пунктов подтвердились, 6 оказались
фактически неверными, плюс найдены дефекты, которых в ревью не было (главный —
потеря последних правок при закрытии редактора).

| Задача | Итог |
| --- | --- |
| `TFD-1.19` | **Data loss:** `flush()` в cleanup эффекта + `pagehide`/`visibilitychange`, `flushRef` держит актуальный `onSave`; закрытие редактора и переключение записи дописывают патч |
| `TFD-1.20` | Быстрая панель получает `selectedMood`; тап применяет настроение к открытой записи, дубли пустышек исчезли (US-3 сохранён) |
| `TFD-1.21` | Карточка вынесена в `EntryRow`: одна кнопка включает дату, «Удалить» — отдельная зона, настроение попало в доступное имя |
| `TFD-1.22` | `lastDeleted` + `restoreLastDeleted` (через `repo.put`, тот же `id`), тост «Отменить» на 10 с, удаление из редактора; нативный `confirm` убран |
| `TFD-1.23` | `groupByDay`: «Сегодня»/«Вчера»/`3 декабря`, `h3` внутри месяца (`h2` остаётся месяцем) |
| `TFD-1.24` | Футер и подсказки без «IndexedDB» и «очистки кеша» |
| `TFD-1.25` | Выбранное настроение: обводка 2px + «✓», токены не менялись |
| `TFD-1.26` | Статус `idle` (нет вечного «Сохранено»), `CharacterCount` и счётчик «0» удалены, настроение озвучивается |
| `TFD-1.27` | Подсказка переехала к пикеру настроения, онбординг пустого списка переписан |

Вынесено в решения владельца: `TFD-1.28` (сокращение тулбара противоречит
US-1 и тесту паритета), `TFD-1.29` (соцссылки футера = откат `TFD-1.18`; FAB).

Проверено на Node 24.22: `yarn test` — **134 теста в 14 файлах** (+12),
`yarn lint`, `yarn type-check`, `yarn format:check` — чисто, `yarn build` — ок,
`make bundle-check` — первый экран **104.4 КиБ** из 150 (запас 45.6), ленивый
чанк редактора 126.4 КиБ, `make styles-check` — зелёный (14 woff2, 188 КиБ).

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

`TFD-1.7` (поиск) реализована и лежит в `review`. Открытые приоритеты по RICE:

1. **`TFD-1.9`** — приватность: CSP (`default-src 'self'; script-src 'self'
   'wasm-unsafe-eval'; connect-src 'self'`) и тест «0 cross-origin». Локальные
   шрифты, `referrer: no-referrer` и отсутствие аналитики уже закрыты
   (`TFD-1.17`); полная приёмка зависит от e2e `TFD-1.13`.
2. **`TFD-1.8`** — бэкап: JSON-экспорт/импорт, Markdown, печать PDF (нужен для
   безопасного откат-деплоя, см. `docs/MIGRATION.md` §4). В `app.css` уже есть
   `@media print`, снимающий скролл-контейнер мобильного каркаса.
3. **`TFD-1.13`/`TFD-1.14`** — Playwright e2e (включая «0 cross-origin») и
   выкатка на тот же origin.
4. **`TFD-1.10`** — PWA-офлайн.

## Итерация: лента, фильтры, мобильный каркас (2026-12-07, TFD-1.30…1.35)

Список перестал быть «30 строк + текст»: появились липкие заголовки дат,
фильтры, честный инфинити-скролл и мобильная модель «история ↔ редактор».
Футер прибит снизу, добавление переехало из FAB в шапку (закрывает решение
`TFD-1.29` по FAB).

| Задача | Итог |
| --- | --- |
| `TFD-1.30` | `groupByMonth` держит «Без даты» последней; `.month__title`/`.day__title` липкие, токены `--size-month-header`/`--size-day-header` в `global.css`, в гейте `check-styles.mjs` и в `SPEC §5.1` |
| `TFD-1.31` | `entities/entry/filter.ts`: настроения (включая «без настроения») + период (`всё время / этот месяц / этот год`); `ListFilters` с нейтральными чипами (`aria-label="Фильтр: …"` — не путаются с `MoodPicker`), счётчик «Показано N из M», пустое состояние фильтра, состояние в zustand без персиста |
| `TFD-1.32` | `features/list/feed.ts` (`PAGE_SIZE=50`, счётчик месяца по полному набору) + `useInfiniteFeed` (IO `rootMargin 600px`, сброс окна только по фильтру, `revealEntry` для undo/выбора), сентинел — настоящая кнопка; тупик «и ещё N» удалён |
| `TFD-1.33` | «+» в `.app-bar` вместо FAB (`.fab` удалён из разметки и CSS); `data-screen` переключает панели без JS-брейкпоинтов; `History API` закрывает запись по «назад»; возврат `scrollTop`; мобильный футер прибит flex-колонкой `100dvh` + `env(safe-area-inset-bottom)`; `@media print` для будущего PDF |
| `TFD-1.34` | `content-visibility: auto` + `contain-intrinsic-size: auto 76px` на `.entry`; замер конвейера: **p50 0.41 мс, p95 0.58 мс** на 2 000 записей (`feed.perf.test.ts`, гейт 50 мс); решение и порог для `@tanstack/react-virtual` — `docs/ADR-005-list-rendering.md` |
| `TFD-1.35` | `SPEC §2 US-5`, `§5/§5.1/§5.2`, `§6` (бюджет p95), `docs/ADR-005`, этот раздел |

Проверено на Node 24.22: `yarn test` — **176 тестов в 18 файлах** (+42 к 134),
`tsc --noEmit` — чисто, `eslint --quiet` — чисто, `prettier --check` — чисто,
`vite build` — первый экран **105.8 КиБ** gzip из 150 (запас 44.2; было 104.4),
ленивый чанк редактора 126.4 КиБ, CSS 17.24 КБ raw / 3.76 КБ gzip,
`make styles-check` и `make assets-check` — зелёные.

Ручная проверка в браузере (по протоколу ADR-005 §«Что НЕ измерено») осталась
за владельцем: long tasks/INP при скролле нельзя снять в CI.

## Итерация: поиск (2026-12-08, TFD-1.7)

Поиск по заголовку и телу записи живёт в том же конвейере фильтра, что и
настроение с периодом: `query?` добавлен в `EntryFilter`; нормализация и
подсветка — чистый модуль, поле ввода — отдельный компонент.

| Что | Где |
| --- | --- |
| `normalizeSearchText`/`normalizeQuery` (нижний регистр, `ё→е`, trim), `entryMatchesQuery`, `highlightSegments` | `entities/entry/search.ts` |
| `query?` в `EntryFilter`; `isFilterActive`/`filterEntries` учитывают поиск; окно сбрасывается по `filterKey` | `entities/entry/filter.ts`, `features/list/useInfiniteFeed.ts` |
| Поле «Поиск по записям», «Найдено: N», «Очистить»; пустой результат — «Ничего не найдено по запросу «…»» + «Сбросить поиск»; совпадения в карточке — `<mark class="search__hit">` | `features/search/SearchBox.tsx`, `features/list/EntryList.tsx`, `app.css` |

Проверено на Node 24.22: `yarn test` — **191 тест в 21 файле** (+15), поиск на
2 000 записей — **p95 0.87 мс** (`search.perf.test.ts`, гейт 20 мс); `tsc
--noEmit`, `eslint`, `prettier --check`, `styles-check`, `assets-check`,
`bundle-check` — зелёные; первый экран **106.2 КиБ** gzip из 150.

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

## Итерация: каркас с «ушами» (2026-12-09, TFD-1.36)

- `.shell` — flex-обёртка с растягивающимися `.shell__ear`; контент в
  `.shell__content` (`--content-max: 1180px`), центрируется и не расползается.
- Скролл только вертикальный и только внутри панелей: `.list` — панель, а
  скролл — в `.list__scroll` (он же `scrollRoot` для липких заголовков и
  `useInfiniteFeed`); поиск и фильтры висят над лентой и не скроллятся.
  `.prose` — скролл текста; шапка/заголовок/настроение/тулбар фиксированы.
- `App.tsx`: `data-layout="split"`, `scrollRoot` теперь `.list__scroll`
  (`listRef`), переход список↔редактор через `data-screen` + History API
  сохранён.
- Проверено на Node 24.22: `yarn test` — 191, `tsc --noEmit`, `eslint`,
  `format:check`, `build` (первый экран 106.2 КиБ gzip), `bundle-check`,
  `assets-check`, `styles-check` — зелёные.

## Итерация: JSON-бэкап и живой счётчик (2026-12-09, TFD-1.8a)

- `features/backup/export.ts`: `buildDiaryExport`/`serializeDiaryExport` (полный
  дамп с `schemaVersion` и `exportedAt`), `exportFileName` (дата в имени),
  `downloadTextFile`/`downloadDiaryJson` (Blob + `<a download>`).
- Футер: кнопка «Сохранить копию» скачивает полный JSON — текст «Сохраните
  копию» перестал быть заглушкой; счётчик «Занято …» пересчитывается после
  изменения записей и на `focus`/`visibilitychange`.
- Проверено на Node 24.22: `make check` — 196 тестов в 22 файлах, первый экран
  106.5 КиБ gzip, bundle/assets/styles — зелёные.

## Итерация: open source (2026-12-09, TFD-1.37)

- `LICENSE` — MIT © 2026 Maxim Boguslavskiy; код проекта открыт.
- `package.json`: `license: MIT`, `author`, `homepage`, `repository`
  (`github.com/maxbogus/thefeelingsdiary`), `bugs`, `keywords`, версия `0.1.0`.
- README: бейдж MIT, секция «Лицензия», строки `LICENSE`/`NOTICE` в таблице
  документов, актуальный статус (поиск + JSON-бэкап готовы).
- `NOTICE`: явно указано, что код — MIT, сторонние — под своими лицензиями.
- Владелец подтвердил права на бренд/логотипы (решение от 2026-12-09).

## Итерация: приватность и CSP (2026-12-09, TFD-1.9)

- `vite.config.ts`: плагин `tfd-csp-meta` (`apply: 'build'`) инжектит CSP-meta
  в `dist/index.html` **только в сборке** — в dev строгий `script-src 'self'`
  сломал бы React Refresh и HMR (`ws://`). Директивы: `default-src 'self'`,
  `script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self'`,
  `img-src 'self' data:`, `style-src 'self' 'unsafe-inline'`, `base-uri 'self'`,
  `form-action 'self'` (ADR-003 §CSP). Vite сериализует `'` как `&#39;` —
  браузер декодирует обратно перед разбором CSP.
- `scripts/check-privacy.mjs`: гейт `make privacy-check` — сканирует `src/`,
  `index.html` и `dist/` на строки `metrika`/`webvisor`/`mc.yandex`, требует
  `referrer=no-referrer` и CSP в собранном `index.html`. Включён в `make check`
  и `make ci-critical` (в `ci-critical` dist проверяется, только если собран).
- Аналитика/Webvisor, локальные шрифты и `referrer` закрыты ранее (`TFD-1.17`);
  здесь добавлены CSP и машинная проверка. e2e «0 cross-origin» — в `TFD-1.13`.
- Проверено на Node 24.22: `make check` — 204 теста в 23 файлах, первый экран
  106.6 КиБ gzip, `privacy`/`styles`/`bundle`/`assets` — зелёные;
  `make ci-critical` — зелёный (lint/format/type).

## Итерация: бэкап Markdown/PDF и импорт JSON (2026-12-09, TFD-1.8)

- `features/backup/markdown.ts`: `buildDiaryMarkdown`/`downloadDiaryMarkdown` —
  группировка месяц→день (как лента), заголовок, настроение, текст; файл
  `thefeelingsdiary-YYYY-MM-DD.md`.
- `features/backup/import.ts`: `parseDiaryImport` (конверт `{app, schemaVersion,
  exportedAt, entries}` + zod) и `importDiary` (построчная валидация
  `EntrySchema`, дубли по id пропускаются, отчёт `{total, imported, skipped,
  invalid, errors}`, запись разом через `putMany`). Чужой/битый файл не трогает
  хранилище.
- Футер: «Скачать Markdown», «Печать в PDF» (`window.print()` + существующий
  `@media print` снимает скролл/высоту, длинные записи не обрезаются),
  «Импорт JSON» (скрытый file input). Кнопка «Сохранить копию» (JSON) осталась.
- Проверено на Node 24.22: `make check` — 213 тестов в 25 файлах (Markdown 4,
  импорт 4, UI 1), первый экран 107.5 КиБ gzip из 150; `ci-critical` — зелёный.

## Итерация: PWA и офлайн (2026-12-09, TFD-1.10)

- `vite-plugin-pwa@2.0.0` (`generateSW`): precache app shell (42 записи, ~1.2 МБ),
  `navigateFallback: 'index.html'` для офлайн-старта, `CacheFirst` для будущих
  `/models/**` (cache `tfd-models`). Проверено: `NavigationRoute` +
  `createHandlerBoundToURL("index.html")` в `sw.js`.
- Манифест: name/short_name/start_url `.`/scope `.` (relative → корректны в
  подпути), display standalone, icons 192/512 + maskable. `base` берётся из
  `VITE_BASE_PATH`: при `/thefeelingsdiary/` все ассеты, manifest и sw.js уходят
  под префикс (проверено сборкой).
- Экран обновления: `features/pwa/UpdatePrompt.tsx` (`useRegisterSW`,
  `registerType: 'prompt'`, `injectRegister: false` → без inline-скрипта, CSP
  цел). Иконки — `scripts/generate-pwa-icons.mjs` (raw PNG, без нативных
  зависимостей), `public/favicon.svg`.
- `scripts/check-pwa.mjs`: гейт `make pwa-check` — манифест installable (поля,
  иконки 192/512/maskable), `dist/sw.js`, `<link rel="manifest">`, нет inline
  `<script>`. Включён в `make check` и `ci-critical`.
- Проверено на Node 24.22: `make check` — 213 тестов; `ci-critical` — зелёный.
  Полный офлайн-e2e — в TFD-1.13.

## Итерация: E2E-набор и приватность/офлайн-тесты (2026-12-09, TFD-1.13)

- `@playwright/test@1.65.2` (dev; chromium 1255 берётся из кэша). `playwright.config.ts`:
  `vite preview` над `dist/` на `127.0.0.1:4173`, один воркер (SW/офлайн),
  trace/screenshot при падении. `make e2e` = `build` + `playwright test`.
- `e2e/diary.spec.ts`: CRUD + reload-персистентность, удаление, поиск по телу,
  миграция legacy-фикстуры (`localStorage["entries"]` → «Перенести 1»). Селекторы
  по ролям/aria-label, не по CSS-классам.
- `e2e/privacy.spec.ts`: «0 cross-origin» (перехват всех запросов, падение на
  чужом origin) и офлайн-старт (`navigator.serviceWorker.ready` → offline →
  reload → создание записи).
- Red-run «0 cross-origin»: временно расширил CSP до `example.com` и вставил
  `<script src="https://example.com/red-run.js">` — тест упал
  (`внешние запросы: https://example.com/red-run.js`), затем `git checkout`.
- `tsconfig` включает `e2e`/`playwright.config.ts` (tsc их проверяет); артефакты
  `playwright-report/`, `test-results/` уже в `.gitignore`.
- Проверено на Node 24.22: `make check` — 213 тестов; `make e2e` — 6/6 зелёных;
  `ci-critical` — зелёный.

## Итерация: T0 — правила вместо модели (2026-12-09, TFD-1.11)

- `src/ml/rules/lexicon.ts`: эмоциональная лексика LOC-TCA-02 (позитив 31,
  негатив 33, неуверенность 21) + интенсификаторы/негаторы/сленг/эмодзи и
  short-text словарь. Атрибуция — `NOTICE`.
- `src/ml/rules/t0.ts`: `evaluateT0` по формуле ADR-002 §T0
  (`tanh(net/(1+log1p words))`, neg·1.2, интенсификаторы, эмодзи, «!», CAPS,
  prior·0.15, пороги θ_hi/θ_lo, гистерезис), приоритет short-text; «мало текста
  и нет лексиконного попадания → нет подсказки». Сопоставление — по токену
  (не подстрокой), многословные маркеры — по вхождению фразы.
- `src/ml/rules/calibration.ts`: macro-согласие, `calibrate` (≥0.70 и ≥20
  размеченных → подсказки включены, иначе выкл).
- Тесты: согласие ≥0.70 macro на 60 размеченных; «Устал»→terrible,
  «Норм»→normal; prior/пороги/гистерезис; p95 на 5 000 записей < 20 мс.
- Проверено на Node 24.22: `make check` — 220 тестов в 27 файлах;
  `ci-critical` — зелёный. Экран калибровки (UI) — в фазе insights (TFD-2.3).

## Итерация: capability probe и mlState (2026-12-09, TFD-1.12)

- `src/ml/probe.ts`: `MlProbeSchema` (gpu/matmulMs/deviceMemory/hardwareConcurrency/
  saveData/effectiveType/storageUsage/storageQuota), `detectWebGpu` (`navigator.gpu`
  + живой `requestAdapter()`), `benchmarkMatmul` (128³×20, детерминированный PRNG +
  прогрев JIT) и чистая `decideTier` по ADR-002 «Детекторы»: T0
  (`save-data`/`network-slow`/`benchmark-failed`/`matmul-slow`), T1
  (`low-memory`/`few-cores`/`no-webgpu`/`matmul-mid`), T2 (ok).
- `src/ml/state.ts`: `ensureMlState` читает `meta.mlState` первым делом —
  повторный запуск **не переигрывает пробу**; сохраняет `tier`/`downgraded`/
  `probe`/`decidedAt`.
- `src/ml/DevPanel.tsx`: dev-панель с числами пробы, рендерится только в
  `import.meta.env.DEV` (`App.tsx`), в прод-бандл не попадает.
- Проверено на Node 24.22: `make check` — 245 тестов в 30 файлах, первый экран
  108.9 КиБ gzip; `ci-critical` — зелёный.

## Итерация: деплой на GitHub Pages (2026-12-10, TFD-1.14)

- `.github/workflows/deploy.yml`: по пушу в `main` (и вручную через
  `workflow_dispatch`) — checkout → Node из `.nvmrc` → `yarn install --immutable`
  → `yarn build` → `configure-pages@v5` → `upload-pages-artifact@v3` (`dist/`) →
  `deploy-pages@v4`. Права `pages: write` + `id-token: write`, `concurrency: pages`
  (`cancel-in-progress: false` — не рвём идущую выкатку). Гейт — `yarn build`
  (`tsc --noEmit` + `vite build`); полный прогон тестов идёт в `ci.yml` на том же
  пуше.
- `base` — дефолтный `/` (custom domain `thefeelingsdiary.ru` = корень origin);
  `VITE_BASE_PATH` остаётся резервом для project-site (`/thefeelingsdiary/`), в
  деплой не задействован.
- Custom domain и DNS настраиваются вне репозитория (GitHub → Settings → Pages →
  Source: GitHub Actions; apex `A`-записи на IP GitHub Pages); `CNAME` в репо не
  хранится.
- Зафиксировано ограничение «single-thread WASM на GH Pages» (ADR-003): платформа
  не задаёт COOP/COEP → threads недоступны; при необходимости — Cloudflare Pages с
  `_headers`. Origin не меняется (ADR-004): nginx остаётся документированным
  резервом на том же домене, миграция записей не страдает.
- README: новый раздел «Деплой», актуализирован «Статус» (бэкап/PWA/CSP/T0 готовы).
- Проверено на Node 24.22: `make check` — 245 тестов в 30 файлах; `ci-critical` —
  зелёный. Живая выкатка (Pages включён + custom domain) — вне репозитория.

## Итерация: шапка и футер (2026-12-10, TFD-1.38)

- Статус хранения и действия бэкапа («Импорт JSON», «Скачать Markdown», «Печать
  в PDF», «Сохранить копию») перенесены из футера в шапку `.app-bar`; футер
  оставлен одной соц-строкой (VK + Alpha Function). Спека — §5/§5.2.
- Кнопка «+» убрана из шапки: создание записи — кнопкой «Новая запись» в шапке
  списка (`.list__tools`). Это чинит мобильный сценарий: «+» был единственным
  входом создания в мобильном списке (quick-mood живёт в панели редактора и там
  скрыт).
- `.app-bar` — `min-height: var(--size-toolbar)` + `flex-wrap`, высота растёт по
  контенту; на ≤860px статус скрыт, действия переносятся на вторую строку. Токен
  `--size-toolbar: 56px` не менялся (`make styles-check` зелёный).
- Пустое состояние списка: «Записей пока нет. Создайте первую запись.»
- Тест TFD-1.33 заменён на «держит создание в списке, а действия бэкапа — в
  шапке»; тесты бэкапа (TFD-1.8) находят кнопки в шапке без изменения имён.
- Проверено на Node 24.22: `make check` — 245 тестов в 30 файлах; `ci-critical` —
  зелёный.

## Итерация: корпусная статистика и пороги (2026-12-11, TFD-1.15)

- `scripts/metrics.mjs` — детерминированный локальный замер (0 сетевых
  запросов): p50/p90/p99 длин, бакеты ≤50/51–200/201–650/>650, символов на
  токен T0 (`textTokens`), вердикт по порогам ADR-002. Источники: `--corpus
  <dir>` (Telegram HTML-экспорты) и `--legacy <file.json>` (записи дневника,
  `content` = RawDraft → plaintext).
- `docs/METRICS.md` — таблица по корпусу **260 775 сообщений** (228 экспортов
  `telegram-chat-analysis/data/raw`): p50 38, p90 165, p99 820, max 4096
  (лимит Telegram), 6.31 симв/токен. Пороги: «модель от 60» — 66.7 % короче 60
  (подтверждён, большинство покрывает T0); cap 2800 — 0.2 % длиннее (штатная
  обрезка «начало+конец», подтверждён). Корпус-чаты — прокси; реальный дневник
  перепроверяется тем же скриптом через `--legacy`.
- Детерминизм/валидация — `make metrics-check` (фикстура + разделы METRICS.md),
  входит в `make check` и `ci-critical`; `make metrics CORPUS=<dir>` пересчитывает
  таблицу.
- Тест `src/ml/metrics.test.ts` (4) — токенизатор = `textTokens`, парсинг
  Telegram-HTML (service исключён, `<br>`/entities), перцентили/бакеты/симв-токен,
  детерминизм, пустой корпус. Декларации типов — `scripts/metrics.d.mts`.

## Следующий шаг

`TFD-1.15` закрывается после приёмки таблицы в `docs/METRICS.md`. Прогон корпуса
через gigachat (разметка/синтетика для калибровки T0/модели) — отдельная задача
TaskHub; API-пример — `~/Repositories/lawcopilot`.

## Итерация: ONNX-конвертация модели настроения (2026-12-11, TFD-2.1)

- `tools/model-export/` — изолированный uv-тулчейн (uv + optimum): `seara/rubert-tiny2-russian-sentiment`
  (rev `ad9be38…`, MIT, `BertForSequenceClassification`, метки 0=neutral/1=positive/2=negative)
  → ONNX `int8` (dynamic QInt8, WASM) и `fp16` (`onnxruntime.transformers.float16`, `keep_io_types`, WebGPU).
  Скрипт `export_onnx.py` печатает sha256/размеры.
- Артефакты в `models/mood/` (gitignored): int8 29 365 824 Б, fp16 58 499 872 Б; оба грузятся в
  onnxruntime и выдают логиты `(1,3)`. Воспроизводимость: повторный прогон → те же sha256
  (torch 2.5.1+cpu, optimum 1.27.0, transformers 4.49.0, opset 17).
- `models.manifest.json` — два пака (`mood` int8, `mood-fp16`) с revision+sha256; `make assets-check`
  зелёный (sha256 ok, без файлов-сирот).
- `docs/MODELS.md` — фактические артефакты/sha256/метки/версии; NOTICE — revision+атрибуция.
- Токенизатор (`vocab.txt`/`tokenizer.json`) — отдельным паком в TFD-2.2 (сюда не входит).

## Итерация: убрана кнопка «Новая запись» (2026-12-11, TFD-1.39)

- Из шапки списка (`.list__tools`) удалена кнопка `.list__add` («Новая запись»),
  проп `onCreate` у `EntryList` и мёртвый CSS. В едином split-лейауте кнопка
  дублировала создание.
- Создание записи — тапом по настроению (включая «Без настроения») в быстром
  пикере панели редактора (US-3); `createEntry` авто-выбирает новую запись.
- Обновлены тесты (`App.test.tsx`: создание пикером, отсутствие `.list__add`,
  переключение экрана) и e2e (`Без настроения` вместо кнопки); SPEC §5.2.

## Итерация: вход создания на мобильном (2026-12-11, TFD-1.40)

- TFD-1.39 убрала мобильный вход создания: пикер настроения живёт в
  `.shell__editor`, а на ≤860px он скрыт в режиме списка (`data-screen='list'`)
  → при нуле записей создать было нечем. Это регресс к тому, что чинила
  TFD-1.38.
- Введено явное состояние `screen: 'list' | 'editor'` в сторе (zustand):
  `select(id)` ставит экран по `selectedId`, новый `openCreate()` открывает
  экран создания без выбранной записи; `createEntry`/`restoreLastDeleted`
  ведут в `editor`, удаление открытой записи — в `list`. `data-screen={screen}`.
- В `.list__tools` вернулась кнопка `.list__add` «Создать запись», но
  **mobile-only**: она открывает экран создания (пикер), а не создаёт пустую
  запись, и скрыта на десктопе (split-панель уже показывает пикер). На экране
  создания — «← К списку» (`.create-back`).
- CSS: `.list__add`/`.create-back` — `display:none` базово, показ в
  `@media (max-width: 860px)`; `.empty--desktop` (подсказка «Выберите запись
  слева») скрыта на мобильном. Типографика/токены не менялись (`styles-check`
  зелёный).
- Тесты: `App.test.tsx` переписан (TFD-1.39/1.40, создание через экран),
  `EntryList.test.tsx` (+`onCreate`), новый e2e на viewport 390×844
  («мобильный каркас ≤860px»). `make check`: 251 юнит-тест, 7 e2e; первый
  экран 108.9 КиБ gzip (< 150).
- Спека — §5.2.

## Итерация: дельта оценки и ML-подсказки (2026-12-12, TFD-2.12)

- Подсказка настроения теперь видна всегда, когда есть сигнал (раньше — только
  при `mood === null`). `MoodHint` получил проп `selected`: без выбора — догадка
  «Похоже на «X»» + «Применить»; при выборе — дельта с машинной оценкой
  («Совпало с подсказкой: «X»» либо «Вы выбрали «Y», подсказка — «X»»).
- Кнопка «Применить» осталась только в режиме догадки: ручной выбор не
  перетирается. После применения подсказка переходит в «Совпало» (без
  `clearHint`).
- Расхождение помечено классом `mood-hint--diff` (цвет `--color-text`,
  типографика не менялась). Согласие — тихое, это не ошибка пользователя.
- Тесты: `MoodHint` (5: догадка, правила, применение, совпадение, дельта),
  `EntryEditor` (применение → «Совпало»; ручной выбор «Плохо» → дельта с
  «Хорошо»). `make check` на Node 24.22.0 — 42 файла / 320 тестов, lint/
  type-check/build ок, бюджет 109.7/150 КиБ, styles/privacy/PWA/metrics ок.

## Итерация: настроение месяца/года и таб «Анализ» (2026-12-13, TFD-2.13)

- `entities/entry/group.ts`: добавлены `yearKey`/`yearLabel` и `groupByYear`
  (зеркало `groupByMonth`: локальная дата, «Без даты» — последней группой).
- `features/insights/aggregate.ts`: чистое ядро — `moodCounts` (вынесен из
  `digest.ts`, один источник правды), `dominantMood` (доминирующее настроение;
  `null` игнорируется, ничья → `good > normal > terrible`, все `null` → `null`),
  `monthlyMood`/`yearlyMood` → `PeriodMood[]` (`key`, `label`, `mood`, `counts`,
  `total`).
- `features/insights/InsightsPanel.tsx`: таб с итогом по годам и месяцам;
  цветная точка настроения через токены, счётчики по состояниям, пустое
  состояние. Агрегаты считаются в `useMemo`, без сети и ML.
- `app/store.ts`: `view: 'diary' | 'insights'` + `setView` (ортогонально
  мобильному `screen` list↔editor). `app/App.tsx`: табы «Дневник»/«Анализ»
  (`role="tablist"`) в шапке каркаса; на вкладке «Анализ» — `InsightsPanel`
  вместо split-shell, `data-screen` продолжает работать на «Дневнике».
- CSS: `.tabs`, `.insights*` на существующих токенах; `@media print` скрывает
  `.tabs` и разворачивает `.insights`. `make styles-check` зелёный.
- Тесты: `aggregate.test.ts` (9), `InsightsPanel.test.tsx` (3), `group.test.ts`
  (+4 на `groupByYear`), `App.test.tsx` (+1 на переключение таба). `make check`:
  53 файла / 406 тестов, type-check/lint/build/budget/styles ок.

## Итерация: ML-настройки в отдельный таб «Настройки» (2026-12-13, TFD-2.14)

- Третий верхнеуровневый таб «Настройки» (`view: 'diary' | 'insights' |
  'settings'`). В него перенесены ML-блоки из панели редактора: `MlPanel`
  («Анализ на устройстве» — согласие, размеры CPU/GPU, «локально») и
  `MlSettingsPanel` («Настройки анализа» — пороги θ_hi/θ_lo, «не предлагать»,
  сброс кэша, ступень лестницы `T1 · причина: …`).
- В «Дневнике» (пустой редактор) остаётся только быстрый пикер настроения
  (US-3) и подсказка «Выберите запись слева или создайте новую».
- `app/App.tsx`: таб `#tab-settings` → `#panel-settings` (role tabpanel);
  ветка `view === 'settings'` рендерит `MlPanel` + `MlSettingsPanel` с теми же
  обработчиками согласия и настроек (`persistConsent`, `handleSettingsChange`,
  `handleResetCache`, `mlState`).
- CSS: `.settings` делит раскладку с `.insights` (своя прокрутка); `@media print`
  разворачивает `.settings`. `make styles-check` зелёный.
- Тесты: `App.test.tsx` (+1: на «Дневнике» ML-панелей нет, на «Настройках» —
  есть, ступень видна). Прогон: 24 теста (App + MlPanel + MlSettingsPanel),
  type-check/lint/styles ок.

## Итерация: полноэкранные табы и таб «Запись» (2026-12-13, TFD-2.15)

- Каркас переведён со сплита на полноэкранную навигацию: `.shell__body` теперь
  `data-layout="single"` на всех ширинах, экран выбирает `data-screen`
  (list↔editor). По умолчанию открыт список на весь экран.
- Новый таб — «Новая запись / Запись»: без выбора это «Новая запись» (быстрый
  пикер настроения + подсказки), с выбранной — «Запись» с датой и временем
  (`formatDateTime`). Тап по записи открывает её на весь экран.
- `app/store.ts`: добавлен `setScreen`; `select`/`openCreate`/`createEntry`/
  `restoreLastDeleted` теперь ставят `view='diary'`, чтобы экран записи
  показывался независимо от прежней вкладки.
- `app/App.tsx`: 4 таба («Дневник»/«Запись»/«Анализ»/«Настройки»); «Дневник» и
  «Запись» — два экрана `view='diary'` (list/editor), активность по
  `view`+`screen`; `aria-labelledby` табпанели переключается под `screen`.
- CSS: `.tabs` переносит длинную подпись (`flex-wrap`), `.tabs__date` — мелкая
  дата в табе. `make styles-check` зелёный.
- Тесты: `App.test.tsx` (+1 на таб записи и дату; `data-layout` → `single`).
  e2e обновлены (создание — из таба «Новая запись», удаление/поиск — с таба
  «Дневник»): `make check` Node 24.22.0 зелёный (первый экран 116.8/150 КиБ),
  `yarn playwright test` — 8/8.

## Итерация: сворачиваемый фильтр (2026-12-13, TFD-2.16)

- Фильтр списка свёрнут по умолчанию: видна строка-заголовок «Фильтры ▾» со
  счётчиком («Записей: N» / «Показано N из M») и бейджем «фильтр» при активном
  фильтре. Тело (чипы настроения + период + «Сбросить») раскрывается кликом
  (`aria-expanded`, `aria-controls="filters-body"`), состояние — в сессии.
- Тело живёт в DOM всегда и прячется CSS-классом `.filters--collapsed` (а не
  условным рендером): так чипы остаются доступны тестам/скринридерам в
  раскрытом состоянии и не ломают существующие проверки.
- `ListFilters.tsx`: `useState(open=false)`, шапка `.filters__head`, тело
  `.filters__body`. CSS: `.filters__toggle`/`.filters__chevron`/`.filters__flag`,
  `.filters--collapsed .filters__body { display: none }` — на существующих
  токенах (`styles-check` зелёный).
- Тесты: `ListFilters.test.tsx` (+2 — сворачивание по умолчанию и бейдж
  активного фильтра), всего 10. `make check` Node 24.22.0 зелёный.

## Итерация: таб «Данные» — хранение и копия (2026-12-13, TFD-2.17)

- Статус «Дневник хранится на этом устройстве» и действия бэкапа («Импорт
  JSON», «Скачать Markdown», «Печать в PDF», «Сохранить копию (N МБ)», PROD-
  ссылка «Старая версия») перенесены из шапки в новый таб **«Данные»**
  (`view='data'`, `#panel-data`). Шапка каркаса теперь — только бренд
  «Feelings diary».
- `app/store.ts`: `view: 'diary' | 'insights' | 'settings' | 'data'`.
  `app/App.tsx`: 5-й таб «Данные» (между «Анализ» и «Настройки»); ветка
  `view === 'data'` рендерит панель «Данные дневника» (`ml-panel`) со статусом,
  действиями и скрытым file-input для импорта (те же обработчики/refs).
- CSS: `.data` делит раскладку со `.insights`/`.settings`; `@media print`
  разворачивает `.data`.
- Тесты: `App.test.tsx` — проверки бэкапа переведены на таб «Данные» (клик по
  вкладке перед проверками), убрана проверка «действия в шапке». Прогон:
  `make check` Node 24.22.0 зелёный, `yarn playwright test` — 8/8.


## Итерация: аналитика по согласию и Google Search Console (2026-12-23, ADR-007)

- Принцип «аналитики нет» пересмотрен: Яндекс.Метрика подключается только по
  явному согласию (опт-ин), Webvisor не подключается никогда, `referrer` —
  `no-referrer`. Google Search Console — только `meta google-site-verification`
  (без трекинга и без согласия).
- `features/analytics/consent.ts`: `meta.analyticsConsent` (`granted|denied`,
  `undefined` = не спрашивали), `applyAnalyticsConsent`, `revokeMetrika`
  (удаляет `<script data-tfd-metrika>`, куки `_ym_*`, ключи `_ym*`/`ym:*`).
  `metrika.ts`: ленивый лоадер `mc.yandex.ru/metrika/tag.js` (`webvisor:false`).
  `ConsentBanner`/`AnalyticsPanel`: баннер на «Дневнике» и блок в «Настройках».
- `vite.config.ts`: CSP `tfd-csp-meta` домены Метрики добавляет только при
  `VITE_YM_COUNTER_ID`; `tfd-gsc-meta` инжектит `google-site-verification` из
  `VITE_GSC_VERIFICATION`; добавлен `.env.example` с обеими переменными.
- Гейты: `check-privacy.mjs` разрешает строки аналитики только в
  `src/features/analytics/`; `e2e/consent.spec.ts` (отказ → 0 запросов,
  согласие → тег Метрики); `e2e/privacy.spec.ts` остаётся (дефолт без
  согласия). `make e2e` собирает с тестовым `VITE_YM_COUNTER_ID=99999999`.
- Доки: `docs/ADR-007-analytics-consent.md`, SPEC §1/§5.4/§6/§7/§8,
  PRIVACY-AUDIT, GOLDEN-RULES §6, README, `.clinerules/00-project.md`.
