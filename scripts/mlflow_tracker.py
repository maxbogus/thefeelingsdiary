#!/usr/bin/env python3
"""MLflow-трекинг бенча с soft-degradation (TFD-2.5.3).

Порт паттерна `ptcg` `mlflow_tracker.py`: `track_run` — context manager, который
логирует params/metrics в experiment `thefeelingsdiary-bench`, если MLflow
доступен и включён, иначе тихо no-op'ит (никогда не роняет бенч).

Включение:
- `TFD_MLFLOW=0|false|no|off` — принудительно выключено (no-op);
- иначе, если `import mlflow` удался — логирование;
- mlflow не установлен/сломан — no-op.

Selftest (не требует mlflow):

    python3 scripts/mlflow_tracker.py --selftest
"""

from __future__ import annotations

import os
import sys
from contextlib import contextmanager
from typing import Any, Iterator, Protocol

EXPERIMENT = "thefeelingsdiary-bench"
_DISABLED_VALUES = {"0", "false", "no", "off"}


class Recorder(Protocol):
    """Что умеет записывать трекер: параметры и метрики прогона."""

    def log_params(self, params: dict[str, Any]) -> None: ...

    def log_metrics(self, metrics: dict[str, float]) -> None: ...


class NullRecorder:
    """Заглушка: никуда не пишет (mlflow выключен или недоступен)."""

    def log_params(self, params: dict[str, Any]) -> None:
        _ = params

    def log_metrics(self, metrics: dict[str, float]) -> None:
        _ = metrics


class MlflowRecorder:
    """Тонкая обёртка над mlflow: глотает ошибки записи, не роняя бенч."""

    def __init__(self, mlflow: Any) -> None:
        self._mlflow = mlflow

    def log_params(self, params: dict[str, Any]) -> None:
        try:
            self._mlflow.log_params({key: str(value) for key, value in params.items()})
        except Exception as exc:  # noqa: BLE001 — soft-degradation
            print(f"[mlflow] log_params пропущен: {exc}")

    def log_metrics(self, metrics: dict[str, float]) -> None:
        try:
            self._mlflow.log_metrics(
                {key: float(value) for key, value in metrics.items()}
            )
        except Exception as exc:  # noqa: BLE001 — soft-degradation
            print(f"[mlflow] log_metrics пропущен: {exc}")


def tracking_enabled() -> bool:
    """Включён только явно: `TFD_MLFLOW=1/true/on` или задан `MLFLOW_TRACKING_URI`.

    По умолчанию (без env) выключен, чтобы обычный прогон не писал локальную
    `mlflow.db` неожиданно.
    """
    value = os.environ.get("TFD_MLFLOW", "").strip().lower()
    if value in _DISABLED_VALUES:
        return False
    if value in {"1", "true", "yes", "on"}:
        return True
    return bool(os.environ.get("MLFLOW_TRACKING_URI", "").strip())


def import_mlflow() -> Any | None:
    """Ленивый импорт mlflow; `None`, если пакет недоступен."""
    try:
        import mlflow  # type: ignore[import-not-found]
    except Exception:  # noqa: BLE001 — нет пакета или сломан импорт
        return None
    return mlflow


@contextmanager
def track_run(
    run_name: str,
    params: dict[str, Any] | None = None,
    *,
    experiment: str = EXPERIMENT,
    mlflow_module: Any | None = None,
) -> Iterator[Recorder]:
    """Логирует прогон в MLflow; no-op при выключенном/недоступном MLflow.

    `mlflow_module` — точка внедрения для тестов (фейковый mlflow). Исключение
    в теле `with` пробрасывается наружу, но `end_run()` всё равно вызывается.
    """
    if not tracking_enabled():
        yield NullRecorder()
        return
    module = mlflow_module if mlflow_module is not None else import_mlflow()
    if module is None:
        yield NullRecorder()
        return

    started = False
    try:
        module.set_experiment(experiment)
        module.start_run(run_name=run_name)
        started = True
    except Exception as exc:  # noqa: BLE001 — трекинг не должен ронять бенч
        print(f"[mlflow] трекинг недоступен: {exc}")

    if not started:
        yield NullRecorder()
        return

    recorder = MlflowRecorder(module)
    if params:
        recorder.log_params(params)
    try:
        yield recorder
    finally:
        try:
            module.end_run()
        except Exception as exc:  # noqa: BLE001 — end_run не критичен
            print(f"[mlflow] end_run пропущен: {exc}")


class _FakeMlflow:
    """Фейковый mlflow для selftest: пишет вызовы в поля."""

    def __init__(self) -> None:
        self.calls: list[str] = []
        self.experiment: str | None = None
        self.params: dict[str, str] | None = None
        self.metrics: dict[str, float] = {}
        self.started = False
        self.ended = False

    def set_experiment(self, name: str) -> None:
        self.experiment = name
        self.calls.append("set_experiment")

    def start_run(self, run_name: str | None = None) -> None:
        self.started = True
        self.calls.append(f"start_run:{run_name}")

    def end_run(self) -> None:
        self.ended = True
        self.calls.append("end_run")

    def log_params(self, params: dict[str, str]) -> None:
        self.params = dict(params)
        self.calls.append("log_params")

    def log_metrics(self, metrics: dict[str, float]) -> None:
        self.metrics.update(metrics)
        self.calls.append("log_metrics")


def _restore(name: str, value: str | None) -> None:
    if value is None:
        os.environ.pop(name, None)
    else:
        os.environ[name] = value


def selftest() -> None:
    """Проверка no-op и логирования без установленного mlflow."""
    prev_flag = os.environ.get("TFD_MLFLOW")
    prev_uri = os.environ.get("MLFLOW_TRACKING_URI")
    try:
        # 0) По умолчанию (без env) трекинг выключен — не пишем локальную БД.
        os.environ.pop("TFD_MLFLOW", None)
        os.environ.pop("MLFLOW_TRACKING_URI", None)
        assert tracking_enabled() is False, "по умолчанию трекинг должен быть выключен"

        # 1) Выключено переменной окружения: NullRecorder, mlflow не трогаем.
        os.environ["TFD_MLFLOW"] = "0"
        disabled = _FakeMlflow()
        with track_run("off", {"a": 1}, mlflow_module=disabled) as recorder:
            assert isinstance(recorder, NullRecorder)
            recorder.log_metrics({"m": 1.0})
        assert disabled.calls == [], disabled.calls

        # 2) Включено + фейковый mlflow: логируются params и metrics.
        os.environ["TFD_MLFLOW"] = "1"
        fake = _FakeMlflow()
        with track_run(
            "run", {"device": "cpu", "samples": 5}, mlflow_module=fake
        ) as recorder:
            recorder.log_metrics({"t_fixed_ms": 40.0, "live_hints": 1.0})
        assert fake.experiment == EXPERIMENT, fake.experiment
        assert fake.params == {"device": "cpu", "samples": "5"}, fake.params
        assert fake.metrics["t_fixed_ms"] == 40.0
        assert fake.metrics["live_hints"] == 1.0
        assert fake.started and fake.ended, fake.calls

        # 3) Исключение в теле пробрасывается, но end_run всё равно вызван.
        os.environ["TFD_MLFLOW"] = "1"
        boom = _FakeMlflow()
        raised = False
        try:
            with track_run("boom", mlflow_module=boom):
                raise RuntimeError("body")
        except RuntimeError:
            raised = True
        assert raised, "исключение тела проглочено"
        assert boom.ended, boom.calls

        # 4) Включение через MLFLOW_TRACKING_URI (без TFD_MLFLOW).
        os.environ.pop("TFD_MLFLOW", None)
        os.environ["MLFLOW_TRACKING_URI"] = "file:///tmp/mlruns"
        assert tracking_enabled() is True, "MLFLOW_TRACKING_URI должен включать трекинг"
    finally:
        _restore("TFD_MLFLOW", prev_flag)
        _restore("MLFLOW_TRACKING_URI", prev_uri)
    print("selftest: OK")


def main(argv: list[str] | None = None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    if "--selftest" in args:
        selftest()
        return 0
    print("использование: python3 scripts/mlflow_tracker.py --selftest")
    return 2


if __name__ == "__main__":
    sys.exit(main())
