# Project map — thefeelingsdiary

Локальный дневник чувств: React + Vite, данные в IndexedDB, ML на устройстве.
Реестр задач: TaskHub, проект `thefeelingsdiary`.

## Архитектура (целевая, по ADR-001/002/003)

```
src/
  app/            # bootstrap, одноэкранный shell (без роутера)
  entities/entry/ # модель записи, zod-схема, сериализация
  features/
    editor/       # TipTap, тулбар, автосейв
    list/         # месячная группировка, infinite scroll
    search/       # поиск по title + plaintext
    mood/         # выбор настроения (3 состояния) + подсказка
    insights/     # ML-панель, тренды
    backup/       # экспорт/импорт JSON, Markdown, печать PDF
  storage/        # IndexedDB-репозиторий, schemaVersion, квоты
  ml/
    worker.ts     # transformers.js + ONNX Runtime Web
    client.ts     # RPC, отмена, кэш по sha256
    packs.ts      # реестр паков моделей (id, revision, dtype, size, license)
  ui/             # примитивы, токены, тема
docs/             # SPEC, ADR, METRICS, MODELS, HANDOFF
```

Ключевые файлы: `docs/SPEC.md` (требования), `docs/ADR-002-compute-ladder.md`
(WebGPU → WASM → правила), `docs/ADR-003-wasm-boundaries.md` (бюджет ассетов).

## Команды

Каркас появится в `TFD-1.1`/`TFD-1.2`; тогда единая точка входа — `make help`
(`install`, `dev`, `build`, `lint`, `type-check`, `test`, `e2e`, `check`,
`ci-critical`, `secrets-scan`, `models-fetch`).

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
