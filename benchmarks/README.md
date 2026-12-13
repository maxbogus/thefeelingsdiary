# Бенчмарки (TFD-2.5)

Рабочая область бенчмарков инференса. Две взаимодополняющие дорожки:

- **Python onnxruntime** — `scripts/bench_onnx.py` (модельный замер, репродьюсибл,
  лог в MLflow): q8/fp16 на CPU/GPU, `p50/p95`, `t_fixed`/`t_per_token`, вердикт
  live-подсказок (`t_fixed > 80 мс` → выкл). Запуск:
  `uv run --with onnxruntime --with tokenizers --with numpy python scripts/bench_onnx.py --pack q8 --device cpu`
- **Браузер (реальный WASM/WebGPU путь)** — Playwright против `vite dev`:
  `yarn playwright test --config playwright.bench.config.ts` (пишет
  `bench-results/browser.json`). Источник истины для порога live-подсказок.

Обе дорожки используют один и тот же порог и формат метрик (`src/ml/bench.ts`).

## Хранилище (TFD-3.8)

Сравнение IndexedDB + in-memory поиск против sqlite-wasm (кандидат для 3.9):

- `scripts/storage_bench.mjs` — sqlite-wasm (node build) + in-memory поиск;
- `benchmarks/browser/idb-bench.spec.ts` — реальный IndexedDB в Chromium.

Обе команды вместе: `make storage-bench`. Числа и решение — `docs/METRICS.md`
(раздел «Хранилище: IndexedDB vs sqlite-wasm»).

## Airflow-трек (TFD-2.5.4)

Воспроизводимый прогон под оркестратором Airflow + MLflow (локальный стек,
без внешней сети):

```bash
make bench-airflow          # airflow-init + postgres/mlflow/webserver/scheduler
make bench-airflow-trigger  # ручной запуск DAG bench_dag
make bench-airflow-down     # остановить стек
```

DAG `dags/bench_dag.py` гоняет те же конфигурации, что и вручную: CPU q8 / CPU fp16
(в scheduler-контейнере, `onnxruntime`), GPU fp16 и браузерный прогон — через
ShortCircuit-гейты (пропускаются, если нет CUDA/Node). Результаты пишутся в
`bench-results/*.json`, прогон логируется в MLflow
(`MLFLOW_TRACKING_URI=http://localhost:5002`, эксперимент `thefeelingsdiary-bench`).
UI Airflow — `http://localhost:8090` (admin / admin по умолчанию).

- `scripts/kdf_bench.mjs` — KDF: PBKDF2 (WebCrypto) vs Argon2id (hash-wasm), `make kdf-bench`; числа и решение — `docs/METRICS.md` (раздел «KDF»).
