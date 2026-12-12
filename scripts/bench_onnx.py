#!/usr/bin/env python3
"""Python-бенчмарк ONNX-модели настроения на устройстве (TFD-2.5.1).

Зеркалит `src/ml/bench.ts`: p50/p95, cold/warm, МНК-аппроксимация
`t_fixed`/`t_per_token` и вердикт live-подсказок (`t_fixed > 80 мс` → выкл).
ONNX и токенайзер грузятся лениво, поэтому `--selftest` и `--synthetic-engine`
работают без onnxruntime — математика проверяется в любом окружении.

Реальный замер (CPU q8):

    uv run --with onnxruntime --with tokenizers --with numpy \\
        python scripts/bench_onnx.py --pack q8 --device cpu --output bench-q8.json

Проверка parity (без зависимостей):

    python3 scripts/bench_onnx.py --selftest
"""

from __future__ import annotations

import argparse
import json
import math
import sys
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Callable

# MLflow-трекер опционален: бенч работает и без него (soft-degradation, TFD-2.5.3).
try:
    from mlflow_tracker import track_run
except Exception:  # noqa: BLE001 — скрипт может запускаться без трекера
    track_run = None  # type: ignore[assignment]

REPO_ROOT = Path(__file__).resolve().parent.parent
MODEL_DIR = REPO_ROOT / "models" / "mood"
ONNX_DIR = MODEL_DIR / "onnx"
# Модель пака `mood` для MLflow-params (совпадает с src/ml/packs.ts и MODELS.md).
MODEL_ID = "seara/rubert-tiny2-russian-sentiment"
MODEL_REVISION = "ad9be38671d4444945734cce7cdaadacc5002cc4"

# Длины из ADR-002, символов.
BENCH_LENGTHS: tuple[int, ...] = (30, 170, 650, 1500)
# Бюджет t_fixed: медленнее — live-подсказки выключены навсегда (ADR-002).
LIVE_HINT_T_FIXED_BUDGET_MS = 80.0
# Сколько прогонов на длину (совпадает с P95_SAMPLES в src/ml/ladder.ts).
BENCH_SAMPLES = 5
# Детерминированный текст-заполнитель (тот же seed, что в src/ml/bench.ts).
_SEED = "сегодня я чувствую спокойствие и радость от обычного дня "
_MODEL_FILES = {"q8": "model_quantized.onnx", "fp16": "model_fp16.onnx"}

# Движок: текст -> время инференса, мс.
Engine = Callable[[str], float]


def synthetic_text(length: int) -> str:
    """Детерминированный текст ровно из `length` символов (воспроизводимость)."""
    if length <= 0:
        return ""
    repeats = -(-length // len(_SEED))  # ceil без float
    return (_SEED * repeats)[:length]


def percentile(values: list[float], p: float) -> float:
    """Nearest-rank перцентиль по возрастанию; 0.0 для пустого набора."""
    if not values:
        return 0.0
    ordered = sorted(values)
    rank = math.ceil((p / 100.0) * len(ordered))
    index = min(len(ordered) - 1, max(0, rank - 1))
    return ordered[index]


def linear_fit(points: list[tuple[float, float]]) -> tuple[float, float]:
    """МНК `y = a + b·x`: `x` — длина, `y` — p50. Возвращает (t_fixed, t_per_token)."""
    n = len(points)
    if n == 0:
        return 0.0, 0.0
    if n == 1:
        return float(points[0][1]), 0.0
    sum_x = sum(x for x, _ in points)
    sum_y = sum(y for _, y in points)
    sum_xy = sum(x * y for x, y in points)
    sum_xx = sum(x * x for x, _ in points)
    denom = n * sum_xx - sum_x * sum_x
    if denom == 0:
        return sum_y / n, 0.0
    slope = (n * sum_xy - sum_x * sum_y) / denom
    intercept = (sum_y - slope * sum_x) / n
    return intercept, slope


def decide_live_hints(t_fixed_ms: float) -> tuple[bool, str]:
    """Вердикт live-подсказок: `t_fixed > 80 мс` -> выключены (ADR-002)."""
    if t_fixed_ms > LIVE_HINT_T_FIXED_BUDGET_MS:
        return False, f"t_fixed {t_fixed_ms:.1f} мс > {LIVE_HINT_T_FIXED_BUDGET_MS:.0f} мс"
    return True, f"t_fixed {t_fixed_ms:.1f} мс <= {LIVE_HINT_T_FIXED_BUDGET_MS:.0f} мс"


@dataclass
class LengthResult:
    """Результат прогонов на одной длине."""

    length: int
    cold_ms: float
    warm_p50_ms: float
    p50_ms: float
    p95_ms: float


def run_length(engine: Engine, length: int, samples: int = BENCH_SAMPLES) -> LengthResult:
    """`samples` вызовов движка на длине; cold — первый, warm — медиана остальных."""
    text = synthetic_text(length)
    runs = [float(engine(text)) for _ in range(max(1, samples))]
    cold = runs[0]
    warm = runs[1:]
    return LengthResult(
        length=length,
        cold_ms=cold,
        warm_p50_ms=percentile(warm, 50) if warm else cold,
        p50_ms=percentile(runs, 50),
        p95_ms=percentile(runs, 95),
    )


def run_bench(
    engine: Engine,
    lengths: tuple[int, ...] = BENCH_LENGTHS,
    samples: int = BENCH_SAMPLES,
) -> tuple[list[LengthResult], float, float, bool, str]:
    """Полный бенч по длинам: точки, t_fixed, t_per_token, вердикт и причина."""
    points = [run_length(engine, length, samples) for length in lengths]
    t_fixed, t_per_token = linear_fit([(point.length, point.p50_ms) for point in points])
    live, reason = decide_live_hints(t_fixed)
    return points, t_fixed, t_per_token, live, reason


def format_markdown(
    points: list[LengthResult],
    t_fixed: float,
    t_per_token: float,
    live: bool,
    reason: str,
    date: str,
    config: str,
) -> str:
    """Markdown-таблица для `docs/METRICS.md` (совместимо с formatBenchMarkdown)."""
    lines = [
        f"Конфигурация: {config} · дата: {date}",
        "| Длина, симв. | cold, мс | warm p50, мс | p50, мс | p95, мс |",
        "|---:|---:|---:|---:|---:|",
    ]
    for point in points:
        lines.append(
            f"| {point.length} | {point.cold_ms:.1f} | {point.warm_p50_ms:.1f} "
            f"| {point.p50_ms:.1f} | {point.p95_ms:.1f} |"
        )
    verdict = "live-подсказки вкл" if live else "live-подсказки выкл"
    lines += [
        "",
        f"t_fixed = {t_fixed:.1f} мс, t_per_token = {t_per_token:.3f} мс/символ",
        f"Вердикт: {verdict} ({reason})",
    ]
    return "\n".join(lines)


def make_synthetic_engine(base_ms: float = 40.0, per_token_ms: float = 0.02) -> Engine:
    """Фейковый движок `inferMs = base + per_token·len` — dry-run и тесты."""

    def engine(text: str) -> float:
        return base_ms + per_token_ms * len(text)

    return engine


def make_onnx_engine(pack: str, device: str) -> Engine:
    """Реальный движок: onnxruntime + WordPiece-токенайзер из models/mood/."""
    # Тяжёлые импорты — только для реального прогона (лениво).
    import numpy as np
    import onnxruntime as ort
    from tokenizers import Tokenizer

    model_path = ONNX_DIR / _MODEL_FILES[pack]
    if not model_path.exists():
        raise FileNotFoundError(f"нет ONNX-модели: {model_path}")
    providers = (
        ["CUDAExecutionProvider", "CPUExecutionProvider"]
        if device == "cuda"
        else ["CPUExecutionProvider"]
    )
    session = ort.InferenceSession(str(model_path), providers=providers)
    tokenizer = Tokenizer.from_file(str(MODEL_DIR / "tokenizer.json"))
    input_names = {item.name for item in session.get_inputs()}

    def engine(text: str) -> float:
        encoding = tokenizer.encode(text)
        ids = encoding.ids[:512] or [0]
        feeds: dict[str, object] = {}
        if "input_ids" in input_names:
            feeds["input_ids"] = np.array([ids], dtype=np.int64)
        if "attention_mask" in input_names:
            feeds["attention_mask"] = np.ones((1, len(ids)), dtype=np.int64)
        if "token_type_ids" in input_names:
            feeds["token_type_ids"] = np.zeros((1, len(ids)), dtype=np.int64)
        start = time.perf_counter()
        session.run(None, feeds)
        return (time.perf_counter() - start) * 1000.0

    return engine


def selftest() -> None:
    """Parity-проверка математики против эталонов из src/ml/bench.ts (без зависимостей)."""
    assert len(synthetic_text(30)) == 30
    assert synthetic_text(0) == ""
    assert percentile([], 50) == 0.0
    assert percentile([10, 20, 30, 40, 50], 50) == 30
    assert percentile([10, 20, 30, 40, 50], 95) == 50

    intercept, slope = linear_fit([(0, 40), (100, 60)])
    assert abs(intercept - 40.0) < 1e-9, intercept
    assert abs(slope - 0.2) < 1e-9, slope
    assert linear_fit([(5, 7)]) == (7.0, 0.0)
    assert linear_fit([]) == (0.0, 0.0)

    assert decide_live_hints(80.0)[0] is True
    assert decide_live_hints(80.1)[0] is False

    points, t_fixed, t_per, live, _ = run_bench(make_synthetic_engine(40, 0.02))
    assert [point.length for point in points] == list(BENCH_LENGTHS)
    assert abs(t_fixed - 40.0) < 1e-3, t_fixed
    assert abs(t_per - 0.02) < 1e-9, t_per
    assert live is True
    _, _, _, live_slow, _ = run_bench(make_synthetic_engine(120, 0.02))
    assert live_slow is False

    md = format_markdown(points, t_fixed, t_per, live, "ok", "2026-12-12", "synthetic")
    assert "| Длина" in md and "t_fixed" in md and "live-подсказки вкл" in md
    print("selftest: OK")


def _track_bench(
    *,
    config: str,
    device: str,
    pack: str,
    samples: int,
    points: list[LengthResult],
    t_fixed: float,
    t_per_token: float,
    live: bool,
) -> None:
    """Логирует прогон в MLflow (soft-degradation: no-op без mlflow, TFD-2.5.3)."""
    if track_run is None:
        return
    metrics: dict[str, float] = {
        "t_fixed_ms": t_fixed,
        "t_per_token_ms": t_per_token,
        "live_hints": 1.0 if live else 0.0,
    }
    for point in points:
        metrics[f"p50_ms_{point.length}"] = point.p50_ms
        metrics[f"p95_ms_{point.length}"] = point.p95_ms
    params = {
        "device": device,
        "dtype": pack,
        "model": MODEL_ID,
        "revision": MODEL_REVISION,
        "samples": samples,
    }
    with track_run(f"bench-{config}", params) as run:
        run.log_metrics(metrics)


def main(argv: list[str] | None = None) -> int:
    """CLI: реальный или синтетический прогон, вывод Markdown + JSON."""
    parser = argparse.ArgumentParser(description="Python onnxruntime-бенч (TFD-2.5.1)")
    parser.add_argument("--pack", choices=["q8", "fp16"], default="q8")
    parser.add_argument("--device", choices=["cpu", "cuda"], default="cpu")
    parser.add_argument("--samples", type=int, default=BENCH_SAMPLES)
    parser.add_argument("--lengths", default="30,170,650,1500", help="длины через запятую")
    parser.add_argument("--config", default="", help="метка конфигурации для Markdown")
    parser.add_argument("--output", default="", help="путь для JSON-результата")
    parser.add_argument("--selftest", action="store_true", help="parity без зависимостей")
    parser.add_argument("--synthetic-engine", action="store_true", help="фейковый движок")
    args = parser.parse_args(argv)

    if args.selftest:
        selftest()
        return 0

    lengths = tuple(int(part) for part in args.lengths.split(",") if part.strip())
    if args.synthetic_engine:
        engine = make_synthetic_engine()
    else:
        engine = make_onnx_engine(args.pack, args.device)
    points, t_fixed, t_per_token, live, reason = run_bench(engine, lengths, args.samples)

    date = time.strftime("%Y-%m-%d")
    config = args.config or f"{args.device} {args.pack} (onnxruntime)"
    print(format_markdown(points, t_fixed, t_per_token, live, reason, date, config))

    payload = {
        "config": config,
        "date": date,
        "pack": args.pack,
        "device": args.device,
        "samples": args.samples,
        "points": [asdict(point) for point in points],
        "t_fixed_ms": t_fixed,
        "t_per_token_ms": t_per_token,
        "live_hints": live,
        "reason": reason,
    }
    _track_bench(
        config=config,
        device=args.device,
        pack=args.pack,
        samples=args.samples,
        points=points,
        t_fixed=t_fixed,
        t_per_token=t_per_token,
        live=live,
    )
    if args.output:
        text = json.dumps(payload, ensure_ascii=False, indent=2)
        Path(args.output).write_text(text, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())

