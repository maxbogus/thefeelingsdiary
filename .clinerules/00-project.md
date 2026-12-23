# Project map — thefeelingsdiary

Локальный дневник чувств: React + Vite, данные в IndexedDB, ML на устройстве.
Реестр задач: TaskHub, проект `thefeelingsdiary`.

## Архитектура (по ADR-001/002/003/004)

```
src/
  app/            # bootstrap, store (zustand), одноэкранный shell (без роутера)
  app/assets/     # логотипы футера (VK, Alpha Function — с исходного сайта; GitHub — знак репозитория)
  i18n/           # локализация: ru/en, t(), plural, useLocale, meta.locale (ADR-009)
  entities/entry/ # zod-модель записи, docToPlaintext, группировка месяцев/дней, фильтр, поиск
  entities/tag/   # теги (ADR-008): normalize, Tag/schema, legacy, ghost, usage, autocomplete, aliases, merge
  features/
    editor/       # TipTap, тулбар, автосейв, единое поле тегов TagsField (ленивый чанк)
    tags/         # панель «Теги» в Настройках: группы и ручной мерж (TagsManagerPanel, ADR-008)
    list/         # липкие заголовки дат, фильтры, окно ленты (feed/useInfiniteFeed), карточки
    migration/    # Draft→TipTap, dry-run, импорт JSON, откат
    mood/         # выбор настроения (3 состояния)
    search/       # поле поиска (SearchBox); нормализация/подсветка — entities/entry/search.ts
    insights/     # ML-панель, тренды (фаза 2)
    backup/       # экспорт/импорт JSON, Markdown, печать PDF (TFD-1.8)
    analytics/    # согласие на статистику (ADR-007), ленивый лоадер Яндекс.Метрики
    theme/        # тема оформления: light/dark/system, ThemePicker (ADR-009)
    locale/       # переключатель языка RU/EN (LanguagePicker, ADR-009)
  storage/        # IndexedDB (idb), schemaVersion (v2: стор tags), квоты, репозитории, миграция тегов
  ml/             # worker.ts, client.ts, packs.ts (фаза 2)
  ui/             # примитивы, токены (пока в app/styles/global.css)
docs/             # SPEC, ADR-001..009, MODELS, MIGRATION, HANDOFF
scripts/          # check-assets.mjs (WASM), check-bundle.mjs (150 КиБ), check-styles.mjs (типографика)
```

Ключевые файлы: `docs/SPEC.md` (требования), `docs/ADR-004-origin-and-legacy-data.md`
(origin, миграция, валидация), `docs/ADR-005-list-rendering.md` (лента: окно,
контейнмент, порог для виртуализации), `docs/MIGRATION.md` (runbook выкатки и
откатa), `docs/ADR-007-analytics-consent.md` (аналитика по согласию и Google
Search Console), `docs/ADR-008-tags.md` (теги: словарь `tags`, единое поле,
ghost-чипсы, мерж), `docs/ADR-009-i18n-and-system-theme.md` (системная тема и
локализация RU/EN).
Дизайн-токены — `src/app/styles/global.css` (шкала и цвета исходного сайта,
TFD-1.17), стили экранов — `src/app/styles/app.css`.

## Команды

Единая точка входа — `make help`:

```bash
make install        # yarn install (Node 24 из .nvmrc)
make dev            # http://localhost:5173
make build          # tsc --noEmit + vite build → dist/
make preview        # предпросмотр собранного бандла
make check          # lint + типы + тесты + build + assets-check + bundle-check + styles-check
make ci-critical    # быстрый гейт для pre-push (< 30 с)
make bundle-check   # первый экран ≤ 150 КиБ gzip (SPEC §6)
make styles-check   # контракт типографики/каркаса старого сайта и локальные шрифты
make assets-check   # манифест моделей и бюджет WASM (ADR-003)
make secrets-scan   # gitleaks по индексированным изменениям
```

## Гочи

1. **Node 24, не 25.** На Node 25 Vitest + jsdom оставляют `localStorage` без
   прототипа — падают все тесты хранилища.
2. **Сторонних запросов нет по умолчанию.** Шрифты локальные (`@fontsource`),
   веса моделей — со своего origin. Аналитика (Яндекс.Метрика) — только по
   согласию (`meta.analyticsConsent`, ленивый consent-модуль
   `features/analytics/`, Webvisor нет), CSP-домены Метрики — только при
   заданном `VITE_YM_COUNTER_ID` (ADR-007). Тест «0 cross-origin» блокирующий
   и проверяет дефолт (без согласия).
3. **`localStorage` — только чтение при миграции.** Удаление источника до
   подтверждения запрещено, откат обязателен.
4. **Веса моделей не в git** (`models/`, `*.onnx` в `.gitignore`).
5. **Никакого чанкинга текста** — 512 токенов покрывают 100% записей
   (замеры в ADR-002); сверх cap — обрезка «начало + конец».
6. **Инференс — по сохранению версии**, не на keystroke; кэш по
   `sha256(text)+model+revision+dtype`.
7. **GitHub Pages не умеет заголовки** → single-thread WASM; threads только на
   хостинге с `_headers`.
8. **Деплой только на тот же origin.** `localStorage` привязан к
   `scheme://host:port`: выкатка на другой домен/схему = потеря доступа к старым
   записям. Основной таргет — nginx на `https://thefeelingsdiary.ru`
   (ADR-004, `docs/MIGRATION.md`).
9. **`content` в legacy — строка JSON, `created` — `Date.toString()`,
   `color` — `red|green|yellow`.** Не «улучшать» формат при чтении: конвертер
   обязан сохранить plaintext побайтово.
10. **Типографика — 1:1 со старым сайтом.** Числа шкалы (h1 96/112 300, p 14/24
    400, месяц 20/24 800 rgba(70,70,70,.3), дата 12/24 Roboto 400 #B8BCC2 …)
    живут в `global.css` и зафиксированы `scripts/check-styles.mjs`. Меняете
    значение — меняете гейт и `docs/SPEC.md` §5, иначе `make check` падает.
    Шрифты — `@fontsource` 5.3.0 (5.3.1 в карантине `npmMinimalAgeGate: 1440`).
11. **Лента: окно, а не пагинация данных.** `PAGE_SIZE = 50` по глобальному
    индексу, счётчик месяца — по полному отфильтрованному набору; окно
    сбрасывается только по смене фильтра (иначе автосейв схлопывает список).
    `content-visibility` вешается на `.entry`, не на `.day`/`.month` — иначе
    липкие заголовки ломаются. Виртуализацию-библиотеку не добавлять без замера
    по протоколу `docs/ADR-005-list-rendering.md`.
12. **Каркас с «ушами» и фиксированный горизонт (TFD-1.36).** `.shell` —
    flex-обёртка с растягивающимися `.shell__ear`, контент в `.shell__content`
    (`--content-max`). Скролл только вертикальный и только внутри панелей:
    список — `.list` (панель), скролл — `.list__scroll` (он же `scrollRoot`
    для липких заголовков и ленты), поиск/фильтры висят над лентой,
    редактор — `.prose` (шапка/тулбар/заголовок фиксированы). Футер прибит
    flex-колонкой `100dvh` (`env(safe-area-inset-bottom)`), не переводить на
    `position: fixed`. Экраны переключает `data-screen` (при `data-layout`;
    на ≤860px каркас одноколоночный), без JS-брейкпоинтов. `@media print`
    обязан снимать `height/overflow`, иначе PDF получит один экран.
13. **Теги — единый словарь и ключи `normalizeTag` (ADR-008).** Запись хранит
    ключи `Entry.tags: string[]`; словарь — стор `tags` (keyPath `key` =
    `normalizeTag(display)`, контракт менять нельзя); `people/situations/goals` —
    это `kind` тега, а не отдельные поля. Миграция IDB v1→v2 идемпотентна; мерж —
    только по кнопке (`meta.tagAliases` + append-only `meta.tagMerges`),
    auto-мержа нет; ghost-чипсы добавляются только кликом (без клика `tags` не
    меняется). Фильтр ленты по тегам — `EntryFilter.tags` (OR), поиск — ещё и по
    ключам тегов.
14. **Локализация и тема (ADR-009).** Русский — дефолт: значения `ru` в
    `src/i18n/messages.ts` совпадают с прежними строками байт-в-байт (на них
    держатся тесты). Новый UI-текст — только через `t('key')` в обеих локалях;
    `en` типизирован по ключам `ru`. Тема `system` резолвится в `light`/`dark`
    до записи в `data-theme`; `:root[data-theme='dark']`-контракт не меняется.
