"""Бенч инференса ONNX — DAG воспроизводимого прогона (TFD-2.5.4).

Оркестрирует 4 конфигурации из docs/METRICS.md §Инференс:
  1. CPU · q8   — onnxruntime (MLAS), исполняется в scheduler-контейнере;
  2. CPU · fp16 — onnxruntime (MLAS), там же;
  3. GPU · fp16 — onnxruntime-gpu + CUDA, гейтится по CUDAExecutionProvider;
  4. Браузер    — Playwright против `vite dev` (window.__tfdBench), гейтится по node/yarn.

Каждая конфигурация — BashOperator, запускающий тот же `scripts/bench_onnx.py`
(или `yarn playwright test`), что и в docs/METRICS.md §Воспроизведение: один
порог live-подсказок и один формат метрик (src/ml/bench.ts). Результаты пишутся
в bench-results/*.json (bind-mount), прогон логируется в MLflow
(soft-degradation через scripts/mlflow_tracker.py).

Schedule: `@once` (или `TFD_BENCH_SCHEDULE`); ручной запуск —
`make bench-airflow-trigger` / `airflow dags trigger bench_dag`.

ShortCircuit-гейты (как в ptcg-playground-agent):
  - should_bench   — моделей нет → весь DAG пропускается;
  - should_gpu     — нет CUDA → GPU-прогон пропускается;
  - should_browser — нет node/yarn → браузерный прогон пропускается.

Идемпотентность: каждый прогон перезаписывает bench-results/<config>.json;
повторный запуск безопасен. GPU и браузер в базовом образе недоступны
(Python-only), поэтому их гейты по умолчанию short-circuit'ят — это не ошибка,
а штатный пропуск до GPU-профиля/хостового окружения.
"""
from __future__ import annotations

import os
import shutil
from datetime import datetime, timedelta
from pathlib import Path

from airflow import DAG
from airflow.operators.bash import BashOperator
from airflow.operators.python import ShortCircuitOperator

# Repo root внутри контейнера (совпадает с WORKDIR в Dockerfile.airflow).
REPO = Path("/opt/tfd")
SCRIPTS = REPO / "scripts"
MODELS = REPO / "models" / "mood" / "onnx"
RESULTS = Path(os.environ.get("TFD_BENCH_RESULTS", REPO / "bench-results"))
SCHEDULE = os.environ.get("TFD_BENCH_SCHEDULE", "@once")

# Единая команда Python-прогона; --pack/--device/--config подставляются per-таской.
PY_BENCH = (
    "python {script} --pack {pack} --device {device} "
    "--config '{config}' --output {results}/{out}.json"
)

MLFLOW_ENV = {
    "MLFLOW_TRACKING_URI": os.environ.get("MLFLOW_TRACKING_URI", "http://mlflow:5000"),
    "TFD_MLFLOW": os.environ.get("TFD_MLFLOW", "1"),
}

DEFAULT_ARGS = {
    "owner": "tfd",
    "depends_on_past": False,
    "retries": 1,
    "retry_delay": timedelta(minutes=1),
    "execution_timeout": timedelta(hours=2),
    "email_on_failure": False,
}


def _has_model() -> bool:
    """Оба ONNX-пака на месте — иначе бенч нечего гонять."""
    return (MODELS / "model_quantized.onnx").is_file() and (
        MODELS / "model_fp16.onnx"
    ).is_file()


def _has_gpu() -> bool:
    """GPU-прогон только если есть драйвер и CUDAExecutionProvider в onnxruntime."""
    if shutil.which("nvidia-smi") is None:
        return False
    try:
        import onnxruntime as ort  # type: ignore[import-not-found]
    except Exception:  # noqa: BLE001 — нет onnxruntime(-gpu)
        return False
    return "CUDAExecutionProvider" in ort.get_available_providers()


def _has_node() -> bool:
    """Браузерный прогон (Playwright) только если есть node + yarn."""
    return shutil.which("node") is not None and shutil.which("yarn") is not None


with DAG(
    dag_id="bench_dag",
    description="Инференс-бенч: CPU q8/fp16, GPU fp16, браузер (TFD-2.5.4)",
    default_args=DEFAULT_ARGS,
    schedule=SCHEDULE,
    start_date=datetime(2026, 1, 1),
    catchup=False,
    max_active_runs=1,
    tags=["tfd", "bench", "onnx"],
) as dag:

    should_bench = ShortCircuitOperator(
        task_id="should_bench",
        python_callable=_has_model,
    )

    bench_cpu_q8 = BashOperator(
        task_id="bench_cpu_q8",
        bash_command=PY_BENCH.format(
            script=SCRIPTS / "bench_onnx.py",
            pack="q8",
            device="cpu",
            config="CPU q8",
            results=RESULTS,
            out="cpu-q8",
        ),
        cwd=str(REPO),
        env=MLFLOW_ENV,
    )

    bench_cpu_fp16 = BashOperator(
        task_id="bench_cpu_fp16",
        bash_command=PY_BENCH.format(
            script=SCRIPTS / "bench_onnx.py",
            pack="fp16",
            device="cpu",
            config="CPU fp16",
            results=RESULTS,
            out="cpu-fp16",
        ),
        cwd=str(REPO),
        env=MLFLOW_ENV,
    )

    should_gpu = ShortCircuitOperator(
        task_id="should_gpu",
        python_callable=_has_gpu,
    )

    bench_gpu_fp16 = BashOperator(
        task_id="bench_gpu_fp16",
        bash_command=PY_BENCH.format(
            script=SCRIPTS / "bench_onnx.py",
            pack="fp16",
            device="cuda",
            config="GPU fp16",
            results=RESULTS,
            out="gpu-fp16",
        ),
        cwd=str(REPO),
        env=MLFLOW_ENV,
    )

    should_browser = ShortCircuitOperator(
        task_id="should_browser",
        python_callable=_has_node,
    )

    bench_browser = BashOperator(
        task_id="bench_browser",
        bash_command="yarn playwright test --config playwright.bench.config.ts",
        cwd=str(REPO),
        env={**MLFLOW_ENV, "BENCH_OUT": f"{RESULTS}/browser.json"},
    )

    # Топология: три независимые ветки от should_bench. CPU q8 -> fp16 строго
    # последовательно — параллельный прогон искажал бы латентность из-за
    # конкуренции за CPU. GPU и браузер гейтятся независимо от CPU-ветки.
    should_bench >> bench_cpu_q8 >> bench_cpu_fp16
    should_bench >> should_gpu >> bench_gpu_fp16
    should_bench >> should_browser >> bench_browser
