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
