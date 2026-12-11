#!/usr/bin/env python3
"""ONNX-конвертация `seara/rubert-tiny2-russian-sentiment` (TFD-2.1).

Воспроизводимый пайплайн (uv + optimum): export fp32 → dynamic int8 (WASM) и
fp16 (WebGPU). Пишет артефакты в `models/mood/` и печатает sha256/размеры в
JSON, чтобы их внесли в `models.manifest.json` и `docs/MODELS.md`.

Revision модели фиксирован константой — смена revision инвалидирует артефакты
и кэш анализа (`sha256(text)+modelId+revision+dtype`, docs/MODELS.md).

Метки классов (`config.json` → `id2label`): 0=neutral, 1=positive, 2=negative.
Лицензия модели — MIT (атрибуция — NOTICE). Запуск: `uv run python export_onnx.py`.
"""

from __future__ import annotations

import hashlib
import json
import shutil
from pathlib import Path

import onnx
from onnxruntime.quantization import QuantType, quantize_dynamic
from onnxruntime.transformers.float16 import convert_float_to_float16
from optimum.exporters.onnx import main_export

MODEL_ID = "seara/rubert-tiny2-russian-sentiment"
REVISION = "ad9be38671d4444945734cce7cdaadacc5002cc4"
OPSET = 17
OUT_DIR = Path(__file__).resolve().parents[2] / "models" / "mood"


def sha256(path: Path) -> str:
    """Возвращает hex-sha256 файла."""
    digest = hashlib.sha256()
    digest.update(path.read_bytes())
    return digest.hexdigest()


def export_fp32(target: Path) -> Path:
    """Экспортирует модель в ONNX fp32 через optimum (task=text-classification)."""
    main_export(
        model_name_or_path=MODEL_ID,
        output=target,
        task="text-classification",
        revision=REVISION,
        opset=OPSET,
    )
    candidates = sorted(target.glob("*.onnx"))
    if len(candidates) != 1:
        raise RuntimeError(f"ожидался ровно один ONNX после export, найдено: {candidates}")
    return candidates[0]


def to_int8(source: Path, target: Path) -> None:
    """Динамическая int8-квантизация весов — вариант для WASM (onnxruntime)."""
    quantize_dynamic(str(source), str(target), weight_type=QuantType.QInt8)


def to_fp16(source: Path, target: Path) -> None:
    """Конвертация весов в fp16 с сохранением fp32 входов/выходов — для WebGPU."""
    model = onnx.load(str(source))
    model_half = convert_float_to_float16(model, keep_io_types=True)
    onnx.save(model_half, str(target))


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    staging = OUT_DIR / "_fp32"
    if staging.exists():
        shutil.rmtree(staging)

    fp32 = export_fp32(staging)
    int8_path = OUT_DIR / "model_int8.onnx"
    fp16_path = OUT_DIR / "model_fp16.onnx"
    to_int8(fp32, int8_path)
    to_fp16(fp32, fp16_path)
    shutil.rmtree(staging, ignore_errors=True)

    report = {
        "modelId": MODEL_ID,
        "revision": REVISION,
        "opset": OPSET,
        "labels": {"0": "neutral", "1": "positive", "2": "negative"},
        "int8": {"file": str(int8_path), "sha256": sha256(int8_path), "bytes": int8_path.stat().st_size},
        "fp16": {"file": str(fp16_path), "sha256": sha256(fp16_path), "bytes": fp16_path.stat().st_size},
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
