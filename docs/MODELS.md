# MODELS — паки моделей и бюджет ассетов

Обновлено: 2026-12-06 (TFD-0.3). Решения — `docs/ADR-002-compute-ladder.md`,
`docs/ADR-003-wasm-boundaries.md`. Машиночитаемый источник истины —
`models.manifest.json`, проверка — `make assets-check`.

## Правила

1. Каждый пак описан в `models.manifest.json`: `id`, `modelId`, `revision`,
   `dtype`, `license`, `sha256`, `file`. Без sha256 пак не проходит гейт.
2. Веса лежат в `models/` (каталог в `.gitignore`) и отдаются **только** со
   своего origin по пути `/models/...`; `env.allowRemoteModels = false`.
3. gzip-размер `*.wasm` в `dist/` — **eager ≤ 1.2 MiB** (всё, кроме ORT),
   **lazy (ORT-рантайм `ort-wasm-*`) ≤ 8 MiB** — грузится только после согласия
   (TFD-2.4). ORT-рантайм бандлится с контент-хэшем в имени, не с CDN.
4. Смена `revision` или `dtype` инвалидирует кэш анализа (ключ —
   `sha256(text)+modelId+revision+dtype`).
5. Лицензия проверяется **до** реализации пака: неизвестная лицензия = пак не
   делаем.

## Паки

| Пак | Модель | dtype | Размер (int8 / fp16) | Лицензия | Задача |
|---|---|---|---|---|---|
| `mood` | `rubert-tiny2-russian-sentiment` (конвертация наша) | int8 → WASM, fp16 → WebGPU | 29.4 МБ / ~60 МБ | MIT | `TFD-2.1` |
| `mood-multi` | `distilbert-base-multilingual-cased-sentiments-student` | int8 | 136 МБ | Apache-2.0 | `TFD-3.3` |
| `semantic` | `paraphrase-multilingual-MiniLM-L12-v2` | int8 | 118 МБ | Apache-2.0 | `TFD-2.7` (ADR-006: включаем) |
| `emotions` | GoEmotions-совместимая (мультиязычная) | — | ~179 МБ | не подтверждена | `TFD-3.2` |

Размеры — фактические, из `huggingface.co/api/models/<id>?blobs=true`
(проверено 2026-12-06), а не оценки «на глаз».

> `semantic` (TFD-2.7): гейт hit-rate **пройден** на реальном корпусе (semantic
> recall@1 100 % vs подстрока 0 %, см. `docs/ADR-006-semantic-pack.md`) — пак
> **включаем**; реализация (экспорт int8 + фича «похожие» за гейтом ≥ 200 символов,
> ядро — `src/ml/semantic.ts`) отложена в Фазу 3 (`TFD-2.7.1`).

### `mood` — конвертация TFD-2.1 (фактические артефакты)

| Артефакт | dtype | Размер | sha256 |
|---|---|---|---|
| `mood/onnx/model_quantized.onnx` | int8 (dynamic, QInt8 → dtype `q8`) | 29 365 824 Б (29.4 МБ) | `0914d78194d40d51a4e189fcab68b8532206b9fdfd4e40ffe703da6fb9928843` |
| `mood/onnx/model_fp16.onnx` | fp16 (`keep_io_types`) | 58 499 872 Б (58.5 МБ) | `ae9fed568725e6fec68ff152fab379d58ea776663f504d0700ee0a28d4ff7a87` |

- Модель: `seara/rubert-tiny2-russian-sentiment`, revision
  `ad9be38671d4444945734cce7cdaadacc5002cc4` (MIT), opset 17.
- Метки (`id2label`): `0=neutral`, `1=positive`, `2=negative`.
- Пайплайн: `tools/model-export` (uv + optimum), `uv run python export_onnx.py`.
- Воспроизведено на torch 2.5.1+cpu, optimum 1.27.0, transformers 4.49.0:
  повторный прогон даёт те же sha256 (int8 — dynamic quantization, fp16 —
  `onnxruntime.transformers.float16`, `keep_io_types`).
- Токенизатор (`tokenizer.json`/`vocab.txt`) и `config.json` лежат рядом с весами
  (layout transformers.js, `TFD-2.2`); ONNX — в `models/mood/onnx/` (`model_quantized.onnx`
  для `dtype:'q8'`, `model_fp16.onnx` для `dtype:'fp16'`).

## Токенизация (влияет на cap)

| Модель | симв/токен (RU) | Символов в 512 токенах | `[UNK]` |
|---|---|---|---|
| `bert-base-multilingual-uncased` | 3.35–3.64 | 1 713–1 865 | 3–9 |
| `rubert-tiny2` | 5.00–5.67 | 2 800–2 900 | 0 |

Отсюда cap: 2 800 символов для tiny, 1 700 — для мультиязычной; сверх cap —
обрезка «начало + конец» с `provenance.truncated`. Чанкинга нет.

## Как добавить пак

```bash
# 1. Конвертация: cd tools/model-export && uv sync && uv run python export_onnx.py
# 2. Положить артефакт в models/<pack>/<file>
# 3. Посчитать sha256 и внести запись в models.manifest.json
sha256sum models/mood/model_int8.onnx
# 4. Проверить гейт
make assets-check
```

## Что проверяет `make assets-check`

- обязательные поля у каждого пака и формат sha256 (64 hex);
- совпадение sha256 для локально присутствующих файлов;
- отсутствие в `models/` файлов, которых нет в манифесте;
- бюджет gzip по `dist/**/*.wasm`: eager (≤1.2 MiB) и lazy ORT-рантайм
  (≤8 MiB, `ort-wasm-*`, после согласия) — раздельно (TFD-2.4).
