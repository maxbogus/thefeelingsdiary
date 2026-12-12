# METRICS — корпусная статистика и пороги (TFD-1.15)

Детерминированный локальный замер: 0 сетевых запросов, данные не покидают устройство.
В репозиторий попадают только агрегаты, не тексты.

> Источник корпуса: Telegram HTML-экспорты: `/home/maxbogus/Repositories/telegram-chat-analysis/data/raw`
>
> Генерируется командой `node scripts/metrics.mjs --write docs/METRICS.md`.

## Распределение длин

Длина — в **символах (code points)** по plaintext записи, проценты — nearest-rank.

| Метрика | Значение |
|---|---:|
| Записей | 260 775 |
| min | 1 |
| p50 | 38 |
| p90 | 165 |
| p99 | 820 |
| max | 4 096 |
| среднее | 86 |

### Бакеты длины (ADR-002)

| Бакет, символов | Записей | Доля |
|---|---:|---:|
| ≤50 | 158 984 | 61.0 % |
| 51–200 | 81 759 | 31.4 % |
| 201–650 | 16 416 | 6.3 % |
| >650 | 3 616 | 1.4 % |

## Токенизация

«Наш токенизатор» — T0-токенизация (`textTokens`: нижний регистр, ё→е,
буквы/цифры/дефис). WordPiece-замер (ADR-002: 5.00–5.67 симв/токен для
`rubert-tiny2`) воспроизводится отдельно в TFD-2.1/2.5, когда в дереве
появится `transformers.js` и `vocab.txt`.

| Метрика | Значение |
|---|---:|
| Символов всего | 22 367 223 |
| Токенов всего | 3 543 159 |
| Символов на токен | 6.31 |

## Пороги (ADR-002)

| Порог | Значение | Корпус | Вердикт |
|---|---:|---|---|
| «Модель от 60 символов» | 60 | короче 60: 173 878 (66.7 %) | подтверждён: больше половины корпуса короче 60 → T0, модель запускается на меньшей части |
| Cap обрезки | 2800 | длиннее 2800: 564 (0.2 %) | подтверждён: длиннее 2800 лишь 0.2 % (max 4 096) — штатная обрезка «начало+конец», данные сохраняются |

Корпус — Telegram-чаты (лимит сообщения 4096 символов). Cap 2800 — граница 512
WordPiece-токенов модели (T1/T2, ADR-002); на реальном корпусе дневника порог
перепроверяется тем же скриптом через `--legacy`.

## Метод воспроизведения

```bash
# Telegram HTML-экспорты (вне этого репозитория, приватные):
node scripts/metrics.mjs --corpus ~/Repositories/telegram-chat-analysis/data/raw --write docs/METRICS.md

# либо legacy-JSON дневника (localStorage["entries"]):
node scripts/metrics.mjs --legacy path/to/entries.json --write docs/METRICS.md
```

Детерминизм: файлы читаются в отсортированном порядке, перцентили — nearest-rank,
длины — code points (`[...text].length`). Проверка: `make metrics-check`.

## Инференс (TFD-2.5)

Латентность ONNX-модели на устройстве, 0 сетевых запросов. Замер снимает
dev-панель «Бенч инференса» (только `import.meta.env.DEV`, рядом с capability
probe): `runBench` из `src/ml/bench.ts` делает по 5 прогонов на длинах
30 / 170 / 650 / 1500 символов и считает p50/p95, cold (первый) / warm,
а также `t_fixed` и `t_per_token` (МНК-аппроксимация p50 по длине).

Ядро бенча — расчёт свободного члена/наклона и вердикт — покрыто юнит-тестами
(`src/ml/bench.test.ts`) с фейковым движком и весов не требует; реальный движок
(worker + ONNX) подставляет dev-панель.

### Решение по live-подсказкам (ADR-002)

`t_fixed` — свободный член аппроксимации, `t_per_token` — наклон, мс/символ.
**Если `t_fixed > 80 мс`, live-подсказки не включаются никогда.** Порог —
`LIVE_HINT_T_FIXED_BUDGET_MS = 80`, вердикт считает `decideLiveHints`.

### Статус: ЧАСТИЧНО — 1 из 3 конфигураций

Число для WASM q8 снято браузерным бенчем (`__tfdBench('T1')`, headless Chromium
через Playwright → `bench-results/browser.json`). WebGPU fp16 и Android требуют
реальных устройств (в headless-WebGPU нет fp16):

| Конфигурация | Дата | t_fixed, мс | t_per_token, мс/символ | Вердикт |
|---|---|---:|---:|---|
| Chromium desktop · WebGPU fp16 | — | — | — | pending (headless без fp16) |
| Chromium desktop · WASM q8 (headless Playwright) | 2026-12-12 | 2.4 | 0.009 | live-подсказки вкл |
| Android Chromium · WASM q8 | — | — | — | pending (нужно устройство) |

### Воспроизведение

```bash
# Веса — из пака `mood`: models/mood/{config.json, tokenizer.json, vocab.txt, onnx/*.onnx}.
# Каталог `models/` лежит в корне и в .gitignore; dev-сервер раздаёт его по /models/.
make dev                                    # http://localhost:5173
# 1. Дать согласие на локальный анализ (панель у редактора).
# 2. Dev-панель «Бенч инференса» → «Прогнать бенч» → «Скопировать Markdown».
```

Без весов прогон отдаст ошибку загрузки движка — числа без реальных ONNX-паков
не записываются.


<!-- eval:begin -->

## Согласие T0 с GigaChat-разметкой (TFD-2.10 / TFD-2.6)

> Snapshot 2026-12-12. Прокси-корпус Telegram (`telegram-chat-analysis/data/raw`),
> сэмпл 60 записей (по 15 на бакет), эталон — разметка GigaChat-2
> (`gigachat/GigaChat-2`, temperature 0). Метки: normal 38 · terrible 10 · good 12.
> Секрет — только `GIGACHAT_CREDENTIALS` из env; corp-CA — `GIGACHAT_CA_BUNDLE`.

`Agreement` — точность T0 среди записей, где T0 дал подсказку; `Покрытие` —
доля записей с подсказкой; `macro-recall` — согласие по классам
(`calibration.macroAgreement`).

| Бакет | Записей | Покрытие T0 | Agreement (hinted) | macro-recall |
|---|---:|---:|---:|---:|
| ≤50 | 15 | 5/15 | 100.0 % | 27.8 % |
| 51–200 | 15 | 15/15 | 66.7 % | 33.3 % |
| 201–650 | 15 | 15/15 | 86.7 % | 50.0 % |
| >650 | 15 | 15/15 | 60.0 % | 59.3 % |
| **всего** | 60 | 50/60 | 74.0 % | 45.8 % |

**Вердикт:** T0 ниже порогов — macro-recall 0.458 < 0.70 (`calibration.MIN_AGREEMENT`)
и accuracy 0.740 < 0.75 (TFD-2.6) → **пак подсказок по умолчанию выключен**.
Слабое место — бакет ≤50: T0 даёт подсказку лишь на 5 из 15 и macro-recall 0.278.
Это подтверждает дизайн «модель от 60 символов» (ADR-002): на коротком бакете нужен
не-правильный предсказатель.

### Воспроизведение

```bash
# 1) Разметка прокси-корпуса (GigaChat-2; без ключа — skip; кэш по sha256):
GIGACHAT_CREDENTIALS=<...> GIGACHAT_CA_BUNDLE=<corp-CA.pem> \
  python3 scripts/ml_eval.py label --corpus <dir> --size 60 --seed 0 \
  --cache eval-cache/cache.json --out eval-labels/labels.jsonl
# 2) Предсказания T0 -> {sha256: mood} (реальный T0, src/ml/rules/t0.ts).
# 3) Оценка и гейт:
python3 scripts/ml_eval.py evaluate --labels eval-labels/labels.jsonl \
  --preds <t0preds.json> --metrics docs/METRICS.md
```

> Примечание: `make metrics` (`scripts/metrics.mjs --write`) перегенерирует раздел
> длин и удалит этот блок — записывайте агрегат eval после метрик.

<!-- eval:end -->
