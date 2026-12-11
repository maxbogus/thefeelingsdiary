# tools/model-export — ONNX-конвертация (TFD-2.1)

Изолированный uv-тулчейн для конвертации `seara/rubert-tiny2-russian-sentiment`
в ONNX: int8 (WASM) и fp16 (WebGPU). В бандл приложения не входит.

## Запуск

```bash
cd tools/model-export
uv sync
uv run python export_onnx.py
```

Артефакты — в `models/mood/` (каталог в `.gitignore`, веса не коммитятся).
sha256/размеры из вывода внести в `models.manifest.json` и `docs/MODELS.md`,
затем прогнать `make assets-check`.

- Revision модели фиксирована в `export_onnx.py` (`REVISION`).
- Метки классов: 0=neutral, 1=positive, 2=negative.
- Лицензия модели — MIT (атрибуция — `NOTICE`).
