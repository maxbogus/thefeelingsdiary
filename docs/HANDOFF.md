# HANDOFF — The Feelings Diary

Обновлено: 2026-12-06. Проект: TaskHub `thefeelingsdiary`.

## Где мы

**Фаза 0 (рамка) выполнена наполовину:** есть репозиторий, спека и три ADR.
Каркас приложения (Vite/React/TS, Makefile, husky) — задачи `TFD-1.1`/`TFD-1.2`,
они ещё не начаты.

## Что сделано

- Реверс-инжиниринг `thefeelingsdiary.ru`: восстановлены модель данных
  (`{color, id, content: Draft RawDraftContentState, created, title}`), модель
  хранилища (`localStorage["entries"]`, единственный ключ), набор фич (список по
  месяцам, поиск по title+plaintext, настроения Good/Terrible/Normal, тулбар
  Draft.js, экспорт PDF через jsPDF+html2canvas, PWA-манифест без service
  worker), а также аналитика Яндекс.Метрики с Webvisor.
- Замер токенизации двух моделей: `rubert-tiny2` — 5.0–5.67 симв/токен, 0
  `[UNK]`; multilingual BERT — 3.35–3.64 симв/токен, 3–9 `[UNK]`. Чанкинг
  отменён, cap 2800 символов.
- Зафиксированы `docs/SPEC.md`, `docs/ADR-001-stack.md`,
  `docs/ADR-002-compute-ladder.md`, `docs/ADR-003-wasm-boundaries.md`.
- Бэклог из 35 задач тремя фазами в TaskHub; в `ready` — `TFD-0.1`, `TFD-0.2`.

## Следующий шаг

`TFD-0.1` — аудит реестра и запись доноров в `~/Repositories/donors.md`.
Далее `TFD-1.1` (каркас) → `TFD-1.2` (Makefile/хуки/CI) → `TFD-1.3` и `TFD-1.4`
(хранилище и миграция — самое рискованное место).

## Открытый вопрос

Есть ли у владельца исходники сайта (репозиторий, а не бандл)? Если да, паритет
Фазы 1 делается по коду и оценка `TFD-1.5`/`TFD-1.6` падает примерно вдвое.

## Инварианты (не нарушать)

1. Данные только локально: ни одной сетевой записи, ни одного third-party
   скрипта. Тест «0 cross-origin» — блокирующий.
2. ML — подсказка: не перезаписывает выбор пользователя, отключается.
3. `localStorage["entries"]` не удаляется до подтверждения миграции.
4. Node 24, не 25 (иначе Vitest + jsdom теряют `localStorage`).
5. Веса моделей не коммитятся; лицензия и sha256 — в `docs/MODELS.md`.
