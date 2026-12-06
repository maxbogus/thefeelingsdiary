# Project map — thefeelingsdiary

Локальный дневник чувств: React + Vite, данные в IndexedDB, ML на устройстве.
Реестр задач: TaskHub, проект `thefeelingsdiary`.

## Архитектура (по ADR-001/002/003/004)

```
src/
  app/            # bootstrap, store (zustand), одноэкранный shell (без роутера)
  entities/entry/ # zod-модель записи, docToPlaintext, месячная группировка
  features/
    editor/       # TipTap, тулбар, автосейв (ленивый чанк)
    list/         # месячные заголовки, карточки, форматирование дат
    migration/    # Draft→TipTap, dry-run, импорт JSON, откат
    mood/         # выбор настроения (3 состояния)
    search/       # поиск по title + plaintext (TFD-1.7, ещё нет)
    insights/     # ML-панель, тренды (фаза 2)
    backup/       # экспорт/импорт JSON, Markdown, печать PDF (TFD-1.8)
  storage/        # IndexedDB (idb), schemaVersion, квоты, репозиторий
  ml/             # worker.ts, client.ts, packs.ts (фаза 2)
  ui/             # примитивы, токены (пока в app/styles/global.css)
docs/             # SPEC, ADR-001..004, MODELS, MIGRATION, HANDOFF
scripts/          # check-assets.mjs (бюджет WASM), check-bundle.mjs (150 КиБ)
```

Ключевые файлы: `docs/SPEC.md` (требования), `docs/ADR-004-origin-and-legacy-data.md`
(origin, миграция, валидация), `docs/MIGRATION.md` (runbook выкатки и откатa).

## Команды

Единая точка входа — `make help`:

```bash
make install        # yarn install (Node 24 из .nvmrc)
make dev            # http://localhost:5173
make build          # tsc --noEmit + vite build → dist/
make preview        # предпросмотр собранного бандла
make check          # lint + типы + тесты + build + assets-check + bundle-check
make ci-critical    # быстрый гейт для pre-push (< 30 с)
make bundle-check   # первый экран ≤ 150 КиБ gzip (SPEC §6)
make assets-check   # манифест моделей и бюджет WASM (ADR-003)
make secrets-scan   # gitleaks по индексированным изменениям
```

## Гочи

1. **Node 24, не 25.** На Node 25 Vitest + jsdom оставляют `localStorage` без
   прототипа — падают все тесты хранилища.
2. **Никаких сторонних запросов.** Шрифты локальные (`@fontsource`), аналитики
   нет, веса моделей — со своего origin. Тест «0 cross-origin» блокирующий.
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
