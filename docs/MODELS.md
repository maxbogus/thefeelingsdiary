# MODELS — паки моделей и бюджет ассетов

Обновлено: 2026-12-06 (TFD-0.3). Решения — `docs/ADR-002-compute-ladder.md`,
`docs/ADR-003-wasm-boundaries.md`. Машиночитаемый источник истины —
`models.manifest.json`, проверка — `make assets-check`.

## Правила

1. Каждый пак описан в `models.manifest.json`: `id`, `modelId`, `revision`,
   `dtype`, `license`, `sha256`, `file`. Без sha256 пак не проходит гейт.
2. Веса лежат в `models/` (каталог в `.gitignore`) и отдаются **только** со
   своего origin по пути `/models/...`; `env.allowRemoteModels = false`.
3. Суммарный gzip-размер `*.wasm` в `dist/` — не более **1.2 MiB**.
4. Смена `revision` или `dtype` инвалидирует кэш анализа (ключ —
   `sha256(text)+modelId+revision+dtype`).
5. Лицензия проверяется **до** реализации пака: неизвестная лицензия = пак не
   делаем.

## Паки

| Пак | Модель | dtype | Размер (int8 / fp16) | Лицензия | Задача |
|---|---|---|---|---|---|
| `mood` | `rubert-tiny2-russian-sentiment` (конвертация наша) | int8 → WASM, fp16 → WebGPU | 29.4 МБ / ~60 МБ | MIT | `TFD-2.1` |
| `mood-multi` | `distilbert-base-multilingual-cased-sentiments-student` | int8 | 136 МБ | Apache-2.0 | `TFD-3.3` |
| `semantic` | `paraphrase-multilingual-MiniLM-L12-v2` | int8 | 118 МБ | Apache-2.0 | `TFD-2.7` |
| `emotions` | GoEmotions-совместимая (мультиязычная) | — | ~179 МБ | не подтверждена | `TFD-3.2` |

Размеры — фактические, из `huggingface.co/api/models/<id>?blobs=true`
(проверено 2026-12-06), а не оценки «на глаз».

## Токенизация (влияет на cap)

| Модель | симв/токен (RU) | Символов в 512 токенах | `[UNK]` |
|---|---|---|---|
| `bert-base-multilingual-uncased` | 3.35–3.64 | 1 713–1 865 | 3–9 |
| `rubert-tiny2` | 5.00–5.67 | 2 800–2 900 | 0 |

Отсюда cap: 2 800 символов для tiny, 1 700 — для мультиязычной; сверх cap —
обрезка «начало + конец» с `provenance.truncated`. Чанкинга нет.

## Как добавить пак

```bash
# 1. Конвертация (uv + optimum) — скрипт появится в TFD-2.1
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
- бюджет gzip по `dist/**/*.wasm` (если сборка есть).
