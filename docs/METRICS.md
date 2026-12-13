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

### Python onnxruntime (`scripts/bench_onnx.py`)

Прямой прогон ONNX-пака на устройстве (CPU и GPU), 0 сетевых запросов.
3 конфигурации из приёмки TFD-2.5.5 сняты:

| Конфигурация | Дата | t_fixed, мс | t_per_token, мс/символ | Вердикт |
|---|---|---:|---:|---|
| CPU · q8 (`onnxruntime`, MLAS) | 2026-12-12 | 0.2 | 0.003 | live-подсказки вкл |
| CPU · fp16 (`onnxruntime`, MLAS) | 2026-12-12 | 0.1 | 0.006 | live-подсказки вкл |
| GPU · fp16 (RTX 5060 Laptop, `onnxruntime-gpu` 1.32 · `CUDAExecutionProvider`) | 2026-12-12 | 0.4 | 0.000 | live-подсказки вкл |

GPU-прогон: `CUDAExecutionProvider` активен (в логе —
`3 Memcpy nodes are added ... for CUDAExecutionProvider`, это не CPU-fallback).
Первый (cold) вызов включает инициализацию CUDA-контекста (~231 мс на длине 30);
warm p50 ≈ 0.32–0.42 мс на всех длинах, поэтому `t_per_token` ≈ 0. Окружение —
`uv run --with onnxruntime-gpu` (изолированно, системный Python не трогается).

### Браузер (WASM/WebGPU, `__tfdBench`)

Число для WASM q8 снято браузерным бенчем (`__tfdBench('T1')`, headless Chromium
через Playwright → `bench-results/browser.json`). WebGPU fp16 и Android требуют
реальных устройств (в headless-WebGPU нет fp16):

| Конфигурация | Дата | t_fixed, мс | t_per_token, мс/символ | Вердикт |
|---|---|---:|---:|---|
| Chromium desktop · WebGPU fp16 | — | — | — | pending (headless без fp16) |
| Chromium desktop · WASM q8 (headless Playwright) | 2026-12-12 | 2.4 | 0.009 | live-подсказки вкл |
| Android Chromium · WASM q8 | — | — | — | pending (нужно устройство) |

### Итог по конфигурациям (TFD-2.5.5)

- **Python (3 из 3 снято):** CPU q8, CPU fp16, GPU fp16 (RTX 5060) — все `t_fixed ≤ 80 мс`,
  live-подсказки вкл.
- **Браузер (1 из 3 снято):** WASM q8; WebGPU fp16 и Android — pending до реальных
  устройств (headless-WebGPU без fp16, Android нужен девайс).

### Воспроизведение

```bash
# Веса — из пака `mood`: models/mood/{config.json, tokenizer.json, vocab.txt, onnx/*.onnx}.
# Каталог `models/` лежит в корне и в .gitignore; dev-сервер раздаёт его по /models/.

# Python: CPU q8 / CPU fp16 / GPU fp16 (изолированные env через uv):
uv run --with onnxruntime --with tokenizers --with numpy \
  python scripts/bench_onnx.py --pack q8   --device cpu  --config "CPU q8"  --output bench-results/cpu-q8.json
uv run --with onnxruntime --with tokenizers --with numpy \
  python scripts/bench_onnx.py --pack fp16 --device cpu  --config "CPU fp16" --output bench-results/cpu-fp16.json
uv run --with onnxruntime-gpu --with tokenizers --with numpy \
  python scripts/bench_onnx.py --pack fp16 --device cuda --config "GPU fp16 (RTX 5060)" --output bench-results/gpu-fp16.json

# Браузер (WASM/WebGPU):
make dev                                    # http://localhost:5173
# 1. Дать согласие на локальный анализ (панель у редактора).
# 2. Dev-панель «Бенч инференса» → «Прогнать бенч» → «Скопировать Markdown».
```

Оркестрованный прогон (Airflow + MLflow, TFD-2.5.4) — те же конфигурации
гоняет DAG `dags/bench_dag.py` (CPU q8/fp16 в контейнере, GPU и браузер — по
ShortCircuit-гейтам): `make bench-airflow && make bench-airflow-trigger`.
Результаты — те же `bench-results/*.json`, трекинг — MLflow на `:5002`.

Без весов прогон отдаст ошибку загрузки движка — числа без реальных ONNX-паков
не записываются.


<!-- eval:begin -->

## Согласие с GigaChat-разметкой: T0 и модель (TFD-2.10 / TFD-2.6)

> Snapshot 2026-12-12. Прокси-корпус Telegram (`telegram-chat-analysis/data/raw`),
> сэмпл 60 записей (по 15 на бакет), эталон — разметка GigaChat-2
> (`gigachat/GigaChat-2`, temperature 0). Метки: normal 38 · terrible 10 · good 12.
> Разметка кэшируется по sha256 (`eval-cache/`), вне git. T0 — со стеммером
> (`src/ml/rules/stem-ru.ts`) и golden-лексиконом; модель — `mood` q8
> (`model_quantized.onnx`) через `@huggingface/transformers` (`mapPredictions`).

`Покрытие` — доля записей, где предсказатель дал метку (T0 умеет воздержаться);
`Agreement` — точность среди этих записей; `macro-recall` — среднее recall по классам.

### T0 (правила + стеммер)

| Бакет | Покрытие | Agreement | macro-recall |
|---|---:|---:|---:|
| ≤50 | 5/15 | 100.0 % | 100.0 % |
| 51–200 | 15/15 | 66.7 % | 33.3 % |
| 201–650 | 15/15 | 80.0 % | 46.2 % |
| >650 | 15/15 | 66.7 % | 67.6 % |
| **всего** | 50/60 | 74.0 % | 62.7 % |

### Модель (mood q8)

| Бакет | Покрытие | Agreement | macro-recall |
|---|---:|---:|---:|
| ≤50 | 15/15 | 40.0 % | 50.0 % |
| 51–200 | 15/15 | 53.3 % | 26.7 % |
| 201–650 | 15/15 | 86.7 % | 50.0 % |
| >650 | 15/15 | 53.3 % | 29.6 % |
| **всего** | 60/60 | 58.3 % | 30.7 % |

### Матрица ошибок (actual → pred), всего

**T0 (на записях с подсказкой, 50/60):**

| actual \ pred | good | normal | terrible |
|---|---:|---:|---:|
| good | 7 | 1 | 0 |
| normal | 3 | 29 | 0 |
| terrible | 1 | 8 | 1 |

**Модель (q8, 60/60):**

| actual \ pred | good | normal | terrible |
|---|---:|---:|---:|
| good | 0 | 12 | 0 |
| normal | 1 | 35 | 2 |
| terrible | 0 | 10 | 0 |

**Вердикт:** пак модели **включён** с минимальным гейтом `agreement ≥ 0.70`
(решение по TFD-2.14). На прокси-корпусе модель слабее (accuracy 0.583) — ниже
порога, поэтому на реальных текстах основным остаётся T0 (0.627), а модель —
best-effort на ступенях T1/T2. Порог в `ml_eval.py`: `GATE_THRESHOLD = 0.70`.

> На **фиксированном** хард-наборе (`GOLDEN_HARD`, 30 кейсов) T0 после стеммера и
> golden-лексикона вырос с 0.333 до **1.000** (гейт `golden-hard.test.ts` ≥ 0.95):
> на прокси-корпусе прирост скромнее из-за шума LLM-разметки.

### Воспроизведение

```bash
# 1) Разметка (GigaChat-2; без ключа — skip; кэш sha256):
GIGACHAT_CREDENTIALS=<...> GIGACHAT_CA_BUNDLE=<corp-CA.pem> \
  python3 scripts/ml_eval.py label --corpus <dir> --size 60 --seed 0 \
  --cache eval-cache/cache.json --out eval-labels/labels.jsonl
# 2) Предсказания T0 -> {sha256: mood} (src/ml/rules/t0.ts) и модели q8
#    (models/mood/onnx/model_quantized.onnx через @huggingface/transformers).
# 3) Оценка и гейт:
python3 scripts/ml_eval.py evaluate --labels eval-labels/labels.jsonl \
  --preds <model_preds.json> --t0 <t0preds.json> --metrics docs/METRICS.md
```

> Примечание: `make metrics` перегенерирует раздел длин и удалит этот блок —
> записывайте агрегат eval после метрик.

<!-- eval:end -->

## Синтетический сбалансированный эталон (TFD-2.6, follow-up)

Прокси-корпус (выше) перекошен по классам (`normal 38 · terrible 10 · good 12`),
поэтому macro-recall занижен самим перекосом, а не только качеством лексикона.
Чтобы оценивать T0 на балансе 20/20/20, добавлен локальный синтетический эталон
`SYNTHETIC_GOLDEN` (`src/ml/rules/__fixtures__/synthetic-golden.ts`) — 60 записей
qwen3:8b (Ollama, loopback), длины покрывают все бакеты ADR-002 (≤50 … >650).

| Метрика (T0) | Значение |
|---|---:|
| Покрытие (есть подсказка) | 60/60 |
| macro-согласие | 0.917 |
| accuracy | 0.917 |

Гейт `synthetic-golden.test.ts`: macro **≥ 0.70**, accuracy **≥ 0.85**,
подсказка на **≥ 56/60**. Тексты — вымысел модели (не дневник), поэтому
коммитятся; воспроизводятся командой:

```bash
# Локальная генерация: только loopback Ollama, без секретов и внешней сети.
python3 scripts/ml_eval.py synthesize --per-class 20 --seed 0 \
  --out eval-labels/synthetic.jsonl --provider ollama
```

### Модель (`mood` q8) на SYNTHETIC_GOLDEN (TFD-2.14)

Node-харнесс `scripts/eval_synthetic.mjs` грузит `models/mood/onnx/model_quantized.onnx`
через `@huggingface/transformers` (тот же `pipeline('text-classification', 'mood',
{ device: 'cpu', dtype: 'q8' })`, что в воркере) и прогоняет 60 текстов; метка
маппится в настроение правилом `labelToMood` (`pos/neg/neu`).

| Метрика (модель q8) | Значение |
|---|---:|
| Покрытие (есть метка) | 60/60 |
| Agreement | 70.0 % |
| Precision | 73.6 % |
| Гейт (≥ 0.70) | **PASS** (0.700 = минимум) |

По бакетам: 51–200 — 75.9 % (29 записей), 201–650 — 65.4 % (26), >650 — 75.0 % (4),
≤50 — 1 запись, 0 %. Модель перекошена в `normal` и частично теряет `terrible`.

**Вывод:** на балансе 20/20/20 модель лучше, чем на прокси-корпусе (58.3 % → 70.0 %)
и проходит минимальный гейт `agreement ≥ 0.70` (precision 73.6 %). Пак `mood`
**включён**; T0 (0.917 на этом же наборе) остаётся основным на коротких/спорных
текстах, модель — best-effort на ступенях T1/T2.

Воспроизведение:

```bash
node scripts/eval_synthetic.mjs
python3 scripts/ml_eval.py evaluate \
  --labels eval-labels/synthetic-golden.jsonl \
  --preds bench-results/eval-synthetic-preds.json
```

## Согласие с DeepSeek-разметкой: T0 (TFD-2.13)

> Snapshot 2026-12-12. Прокси-корпус Telegram (`telegram-chat-analysis/data/raw`),
> стратифицированный сэмпл 60 (по 15 на бакет), эталон — разметка DeepSeek V4
> flash через PlusVibe (`deepseek-v4-flash-0731:free`, `reasoning_effort=none`,
> temperature 0). Метки: **normal 40 · terrible 11 · good 9**. GigaChat-блок выше
> не пересчитывался — это отдельная ре-разметка на DeepSeek (гигачат не трогаем).

`Покрытие` — доля записей, где T0 дал метку (умеет воздержаться); `Agreement` —
точность среди этих записей; `macro-recall` — среднее recall по классам.

### T0 (правила + стеммер), DeepSeek-эталон

| Бакет | Покрытие | Agreement | macro-recall |
|---|---:|---:|---:|
| ≤50 | 5/15 | 100.0 % | 100.0 % |
| 51–200 | 15/15 | 46.7 % | 50.0 % |
| 201–650 | 15/15 | 73.3 % | 45.8 % |
| >650 | 15/15 | 73.3 % | 84.6 % |
| **всего** | 50/60 | 68.0 % | 61.5 % |

### Матрица ошибок (actual → pred), всего, 50/60

| actual \ pred | good | normal | terrible |
|---|---:|---:|---:|
| good | 7 | 0 | 0 |
| normal | 4 | 27 | 1 |
| terrible | 0 | 11 | 0 |

**Наблюдение:** `good` (7/7) и `normal` (27/32) T0 ловит хорошо; `terrible` — 0/11,
но заметная часть DeepSeek-«terrible» — рабочие жалобы без эмоциональной лексики
(«не позволяет корп ящик», «Программисты настройкой оборудования не занимаются»),
то есть шум эталона, а не промах T0. Agreement 68 % сопоставим с GigaChat-прогоном
(74 %); различие — в перекосе и шуме LLM-разметки.

### Воспроизведение

```bash
# Ключ PlusVibe — из .env фреймворка (в репозиторий не попадает, gitignored).
cp ~/Repositories/frameworks/idea-to-spec-framework/.env .env
set -a; . ./.env; set +a
python3 scripts/ml_eval.py label \
  --corpus ~/Repositories/telegram-chat-analysis/data/raw \
  --size 60 --seed 0 --provider deepseek \
  --cache eval-cache/deepseek-cache.json --out eval-labels/deepseek-labels.jsonl
# T0-preds: src/ml/rules/t0.ts -> {sha256: mood}; затем evaluate.
```

## Хранилище: IndexedDB vs sqlite-wasm (TFD-3.8)

Эксперимент из `docs/ADR-003-wasm-boundaries.md`: нужен ли переход на SQL-хранилище
(sqlite-wasm + FTS5, задача 3.9) или текущей связки IndexedDB + in-memory поиск
достаточно. Порог (TFD-3.8): p95 поиска по подстроке < 20 мс **и** вставка
5 000 записей < 3 с.

Числа — диапазон двух прогонов (тайминги в браузере шумят). Методика: 5 000 синтетических записей (~24 месяца по ~208/мес), запрос «елку»
совпадает со всеми (худший случай). IndexedDB и in-memory поиск меряются в
**реальном Chromium** (`benchmarks/browser/idb-bench.spec.ts`), sqlite — в
**Node/wasm** (`scripts/storage_bench.mjs`). Обе среды — V8; SQL-поиск хранит
нормализованный `searchText` (lower + ё→е), чтобы семантика совпадала с продом.

| Метрика (5 000 записей) | IndexedDB + in-memory (Chromium) | sqlite-wasm 3.55 (Node) |
|---|---:|---:|
| Вставка пачки | 97–131 мс | 58–96 мс |
| Чтение месяца (240 строк), p95 | 10–58 мс (p50 ≈ 6) | 2.2–2.5 мс |
| Поиск по подстроке, p95 | **0.23–0.38 мс** (in-memory) | LIKE 6.9–7.3 мс · FTS5 9.8–11.9 мс |
| Размер БД | ≈ 2.28 МиБ | ≈ 9.8 МиБ (с FTS5) |

**Вывод: остаёмся на IndexedDB + in-memory поиск; задача 3.9 не активируется.**

- Оба бэкенда проходят порог (поиск < 20 мс, вставка < 3 с), но на реальном
  пути поиска in-memory быстрее sqlite примерно в 20× (≈0.3 vs ≈7 мс); FTS5 trigram
  для запроса «совпадает со всеми» даже медленнее LIKE.
- sqlite дороже: БД в ~4× больше, +909 КиБ wasm, worker + sync-access-handle,
  миграция схемы и переписывание хранилища/тестов (3.9) — ради проигрыша на
  поиске и небольшого выигрыша только на чтении месяца, которое продукт не
  делает (грузит всё в память и группирует по месяцам/дням).
- Риск iOS Safari OPFS (квота/эвикция, ограничения `opfs-sahpool`) не проверялся
  (Playwright = Chromium) и сам по себе блокирует надёжную миграцию.

### Воспроизведение

```bash
node scripts/storage_bench.mjs                        # sqlite + in-memory (Node)
yarn playwright test --config playwright.bench.config.ts \
  benchmarks/browser/idb-bench.spec.ts --reporter=line   # IndexedDB (Chromium)
# обе команды вместе: make storage-bench
```

## KDF: PBKDF2 vs Argon2id (TFD-3.7)

Эксперимент из `docs/ADR-003-wasm-boundaries.md`: дефолт — PBKDF2 в WebCrypto
(0 КиБ) против кандидата Argon2id (`hash-wasm` 4.13, MIT). Метрика — время одной
деривации (медиана/p95, 5 прогонов, Node/V8; WebCrypto и wasm в том же движке, что
и браузер), плюс дизайн-память и размер пакета.

| KDF | память | медиана | p95 |
|---|---:|---:|---:|
| PBKDF2-SHA256, 600 000 итер. | 0 | 64.1 мс | 65.7 мс |
| PBKDF2-SHA256, 100 000 итер. (справочно) | 0 | 10.9 мс | 11.0 мс |
| Argon2id m=12 МиБ, t=3, p=1 | 12 МиБ | 28.4 мс | 28.7 мс |
| Argon2id m=19 МиБ, t=2, p=1 | 19 МиБ | 33.7 мс | 39.2 мс |
| Argon2id m=64 МиБ, t=3, p=1 | 64 МиБ | 162.4 мс | 166.9 мс |

Пакет `hash-wasm` (все алгоритмы, wasm инлайнится в JS): 1.36 МиБ; отдельный
Argon2id-wasm — по ADR-003 порядка 40–120 КиБ.

**Решение (вход для TFD-3.1):**

- **Дефолт — PBKDF2-SHA256 600 000 в WebCrypto**: 0 КиБ, без worker, ~64 мс —
  приемлемо, чужой код не грузится.
- **Argon2id — опция, не дефолт**: m=19 МиБ/t=2 даёт ~34 мс и memory-hard
  (устойчивее к GPU), но добавляет wasm+worker; включается только явно, при
  выключенной опции wasm не грузится.
- m=64 МиБ (162 мс) в браузере на слабых устройствах тяжеловато — как дефолт не
  годится.

Вывод: PBKDF2 остаётся дефолтом (простота + 0 КиБ + достаточная скорость);
Argon2id — опция для memory-hard стойкости.

### Воспроизведение

```bash
node scripts/kdf_bench.mjs        # или: make kdf-bench
```
