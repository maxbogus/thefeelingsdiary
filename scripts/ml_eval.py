#!/usr/bin/env python3
"""Dev-инструмент оценки качества подсказок настроения (TFD-2.6 / TFD-2.10).

Вне пользовательского бандла. Работает с публичным прокси-корпусом Telegram
(HTML-экспорты `ChatExport_*/messages*.html`), размечает его через GigaChat-2
(soft-degradation: без ключа -- skip, 0 сети) и считает согласие подсказок с
эталоном по бакетам длины (<=50 / 51-200 / 201-650 / >650).

Команды:
    extract   -- plaintext, длины и бакеты из `--corpus <dir>` (0 сети)
    sample    -- стратифицированный сэмпл N записей по бакетам (детерминирован)
    label     -- разметка GigaChat-2 (кэш по sha256; без ключа -- skip)
    evaluate  -- agreement/precision, матрица ошибок и гейт порога
    selftest  -- проверки без сети/ключей на фикстурах

Секреты: ключ только из env `GIGACHAT_CREDENTIALS`; 0 сети кроме origin
gigachat. Приватность: корпус и размеченный JSONL не коммитятся (вне git).

Формат извлечения повторяет `scripts/metrics.mjs` (единый контракт корпуса):
сообщения `<div class="message ...">`, сервисные пропускаются, текст -- из
`<div class="text">` с декодированием HTML-сущностей.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import random
import re
import sys
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

#: Порядок классов настроения -- единый для матрицы ошибок и гейта.
LABELS: tuple[str, ...] = ("good", "normal", "terrible")
#: Бакеты длины (ADR-002): границы включительно, у последнего верхней нет.
BUCKETS: tuple[tuple[str, int, int | None], ...] = (
    ("<=50", 0, 50),
    ("51-200", 51, 200),
    ("201-650", 201, 650),
    (">650", 651, None),
)
MODEL_MIN_CHARS = 60
DEFAULT_SAMPLE = 60
GATE_THRESHOLD = 0.70


@dataclass(frozen=True)
class Message:
    """Одно сообщение корпуса: plaintext, длина (code points), бакет, sha256."""

    text: str
    length: int
    bucket: str
    sha256: str


def decode_html(raw: str) -> str:
    """`<br>` -> `\n`, теги удаляются, HTML-сущности декодируются (`&amp;` -- последним)."""
    text = re.sub(r"<br\s*/?>", "\n", raw, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", "", text)
    replacements = (
        ("&nbsp;", " "),
        ("&lt;", "<"),
        ("&gt;", ">"),
        ("&quot;", '"'),
        ("&#39;", "'"),
        ("&apos;", "'"),
        ("&amp;", "&"),
    )
    for needle, value in replacements:
        text = text.replace(needle, value)
    return text.strip()


def extract_message_texts(html: str) -> list[str]:
    """Извлекает тексты сообщений; сервисные и медиа без подписи пропускаются."""
    texts: list[str] = []
    for block in re.split(r'<div class="message\b', html)[1:]:
        quote = block.find('"')
        class_name = block[:quote] if quote != -1 else ""
        if "service" in class_name:
            continue
        match = re.search(r'<div class="text[^"]*">([\s\S]*?)</div>', block)
        if match is None:
            continue
        text = decode_html(match.group(1))
        if text != "":
            texts.append(text)
    return texts


def bucket_of(length: int) -> str:
    """Бакет длины по границам ADR-002 (включительно)."""
    for name, low, high in BUCKETS:
        if length >= low and (high is None or length <= high):
            return name
    return BUCKETS[-1][0]


def sha256_text(text: str) -> str:
    """sha256 текста (hex) -- ключ кэша разметки."""
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def load_html_corpus(directory: Path) -> list[str]:
    """Читает `ChatExport_*/messages*.html` в отсортированном порядке (детерминизм)."""
    if not directory.is_dir():
        raise FileNotFoundError(f"корпус не найден: {directory}")
    texts: list[str] = []
    chats = sorted(
        path
        for path in directory.iterdir()
        if path.is_dir() and path.name.startswith("ChatExport")
    )
    for chat in chats:
        files = sorted(
            f for f in chat.iterdir() if re.fullmatch(r"messages\d*\.html", f.name)
        )
        for file in files:
            texts.extend(extract_message_texts(file.read_text(encoding="utf-8")))
    return texts


def to_messages(texts: list[str]) -> list[Message]:
    """Оборачивает тексты в `Message` с длиной в code points и бакетом."""
    messages: list[Message] = []
    for text in texts:
        length = len(text)  # Python str = code points (паритет с [...text].length)
        messages.append(
            Message(
                text=text,
                length=length,
                bucket=bucket_of(length),
                sha256=sha256_text(text),
            )
        )
    return messages


def stratified_sample(
    messages: list[Message], size: int = DEFAULT_SAMPLE, seed: int = 0
) -> list[Message]:
    """Стратифицированный сэмпл по бакетам: round-robin, детерминирован по seed.

    Внутри бакета порядок -- (длина, sha256); выбор -- по кругу между бакетами,
    поэтому каждый бакет представлен, пока в нём есть записи. Дефицит бакета не
    дублируется: берём сколько есть. Итоговый порядок перемешивается seed-ом.
    """
    if size <= 0 or not messages:
        return []
    by_bucket: dict[str, list[Message]] = {name: [] for name, _low, _high in BUCKETS}
    for message in messages:
        by_bucket[message.bucket].append(message)
    for items in by_bucket.values():
        items.sort(key=lambda message: (message.length, message.sha256))

    cursors = {name: 0 for name in by_bucket}
    order = [name for name, _low, _high in BUCKETS]
    chosen: list[Message] = []
    while len(chosen) < size:
        progressed = False
        for name in order:
            if len(chosen) >= size:
                break
            items = by_bucket[name]
            if cursors[name] >= len(items):
                continue
            chosen.append(items[cursors[name]])
            cursors[name] += 1
            progressed = True
        if not progressed:
            break
    random.Random(seed).shuffle(chosen)
    return chosen


class LabelCache:
    """Кэш меток: sha256(text) -> label; персистится в JSON (append-safe)."""

    def __init__(self, path: Path | None = None) -> None:
        self._path = path
        self._data: dict[str, str] = {}
        if path is not None and path.is_file():
            self._data = json.loads(path.read_text(encoding="utf-8"))

    def get(self, key: str) -> str | None:
        return self._data.get(key)

    def put(self, key: str, label: str) -> None:
        if label not in LABELS:
            raise ValueError(f"недопустимая метка: {label}")
        self._data[key] = label

    def save(self) -> None:
        if self._path is None:
            return
        self._path.parent.mkdir(parents=True, exist_ok=True)
        self._path.write_text(
            json.dumps(self._data, ensure_ascii=False, indent=2), encoding="utf-8"
        )


class Labeler(Protocol):
    """Контракт разметчика: текст -> метка из LABELS."""

    def label(self, text: str) -> str: ...


class FakeLabeler:
    """Детерминированный labeler для selftest (без сети)."""

    def __init__(self, mapping: dict[str, str]) -> None:
        self._mapping = mapping
        self.calls = 0

    def label(self, text: str) -> str:
        self.calls += 1
        return self._mapping.get(text, "normal")


class LabelingSkipped(RuntimeError):
    """Разметка недоступна (нет ключа/пакета); прогон продолжается без метки."""


class LabelingError(RuntimeError):
    """Ошибка внешнего API разметки (HTTP/сеть)."""


class GigaChatLabeler:
    """Разметка через GigaChat-2 (litellm, OAuth по `GIGACHAT_CREDENTIALS`).

    Soft-degradation: без ключа `available()` = False, сеть не трогается.
    """

    MODEL = "gigachat/GigaChat-2"
    PROMPT = (
        "Определи настроение сообщения. Ответь одним словом: good, normal или "
        "terrible.\n\nСообщение:\n{text}"
    )

    @staticmethod
    def available() -> bool:
        return bool(os.environ.get("GIGACHAT_CREDENTIALS", "").strip())

    def __init__(self) -> None:
        if not self.available():
            raise LabelingSkipped("GIGACHAT_CREDENTIALS не задан -- разметка пропущена")
        try:
            import litellm  # type: ignore[import-not-found]
        except Exception as exc:  # noqa: BLE001 -- soft-degradation
            raise LabelingSkipped(f"litellm недоступен: {exc}") from exc
        self._litellm = litellm
        # 0 сети кроме origin GigaChat: не тянуть remote cost-map с github.
        os.environ.setdefault("LITELLM_LOCAL_MODEL_COST_MAP", "True")
        # Corp MitM / сертификат Минцифры: доверяем доп. CA, а не отключаем TLS.
        ca = (
            os.environ.get("GIGACHAT_CA_BUNDLE", "")
            or os.environ.get("REQUESTS_CA_BUNDLE", "")
            or os.environ.get("SSL_CERT_FILE", "")
        ).strip()
        self._ca = ca or None
        if self._ca:
            os.environ.setdefault("SSL_CERT_FILE", self._ca)
            os.environ.setdefault("REQUESTS_CA_BUNDLE", self._ca)

    def label(self, text: str) -> str:
        extra: dict[str, object] = {"timeout": 30}
        if self._ca is not None:
            extra["ssl_verify"] = self._ca
        response = self._litellm.completion(
            model=self.MODEL,
            messages=[
                {"role": "user", "content": self.PROMPT.format(text=text[:2000])}
            ],
            temperature=0,
            **extra,
        )
        content = str(response.choices[0].message.content).strip().lower()
        for label in LABELS:
            if label in content:
                return label
        return "normal"


class OllamaLabeler:
    """Разметка локальным LLM через Ollama (localhost:11434), без секретов/сети.

    Только loopback. Модель по умолчанию `qwen3:8b` (переопределяется env
    `TFD_OLLAMA_MODEL` или `--model`). Для qwen3 добавляется `/no_think`.
    """

    URL = "http://localhost:11434/api/generate"
    TAGS = "http://localhost:11434/api/tags"
    DEFAULT_MODEL = "qwen3:8b"
    PROMPT = GigaChatLabeler.PROMPT

    def __init__(self, model: str = "") -> None:
        self._model = model or os.environ.get("TFD_OLLAMA_MODEL", self.DEFAULT_MODEL)

    @staticmethod
    def available() -> bool:
        try:
            urllib.request.urlopen(OllamaLabeler.TAGS, timeout=2).close()
            return True
        except Exception:  # noqa: BLE001 -- soft-degradation
            return False

    def label(self, text: str) -> str:
        payload = json.dumps(
            {
                "model": self._model,
                "prompt": self.PROMPT.format(text=text[:2000]) + "\n/no_think",
                "stream": False,
                "think": False,
                "options": {"temperature": 0},
            }
        ).encode("utf-8")
        request = urllib.request.Request(
            self.URL, data=payload, headers={"Content-Type": "application/json"}
        )
        with urllib.request.urlopen(request, timeout=60) as response:
            content = str(json.load(response).get("response", "")).strip().lower()
        for label in LABELS:
            if label in content:
                return label
        return "normal"


class DeepSeekLabeler:
    """Разметка DeepSeek через PlusVibe (OpenAI-совместимый агрегатор).

    Эндпоинт -- `PLUSVIBE_BASE_URL` (по умолчанию https://plusvibeapi.ru/v1),
    ключ -- `PLUSVIBE_API_KEY`. `reasoning_effort="none"` обязателен: иначе
    DeepSeek «думает» в `reasoning_content` и оставляет `content` пустым.
    Без ключа `available()` = False, сеть не трогается (soft-degradation).
    """

    DEFAULT_BASE_URL = "https://plusvibeapi.ru/v1"
    DEFAULT_MODEL = "deepseek-v4-flash-0731:free"
    PROMPT = GigaChatLabeler.PROMPT
    #: Ключи окружения (первый непустой), как в коннекторе фреймворка.
    API_KEY_ENVS: tuple[str, ...] = (
        "PLUSVIBE_API_KEY",
        "DEEPSEEK_API_KEY",
        "OPENAI_API_KEY",
    )

    def __init__(self, model: str = "") -> None:
        self._model = model or os.environ.get("TFD_PLUSVIBE_MODEL", self.DEFAULT_MODEL)

    @staticmethod
    def api_key() -> str:
        for name in DeepSeekLabeler.API_KEY_ENVS:
            value = os.environ.get(name)
            if value:
                return value
        return ""

    @staticmethod
    def base_url() -> str:
        default = DeepSeekLabeler.DEFAULT_BASE_URL
        return (os.environ.get("PLUSVIBE_BASE_URL") or default).rstrip("/")

    @staticmethod
    def available() -> bool:
        return bool(DeepSeekLabeler.api_key())

    def build_payload(self, text: str) -> dict[str, object]:
        """Тело запроса к `/chat/completions`; reasoning выключен."""
        return {
            "model": self._model,
            "messages": [
                {"role": "user", "content": self.PROMPT.format(text=text[:2000])}
            ],
            "stream": False,
            "temperature": 0,
            "top_p": 1,
            "max_tokens": 64,
            "reasoning_effort": "none",
        }

    def label(self, text: str) -> str:
        return self.extract_label(self._post(self.build_payload(text)))

    def _post(self, payload: dict[str, object]) -> str:
        """POST `/chat/completions`; при HTTP 400 с `temperature` -- повтор с 1.0."""
        target = self.base_url() + "/chat/completions"

        def send(body: dict[str, object]) -> str:
            request = urllib.request.Request(
                target,
                data=json.dumps(body).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {self.api_key()}",
                },
            )
            try:
                with urllib.request.urlopen(request, timeout=60) as response:
                    data = json.load(response)
            except urllib.error.HTTPError as exc:
                detail = exc.read().decode("utf-8", "replace")[:300]
                raise LabelingError(f"HTTP {exc.code}: {detail}") from exc
            except urllib.error.URLError as exc:
                raise LabelingError(f"API недоступен на {target}: {exc}") from exc
            return DeepSeekLabeler._content_of(data)

        try:
            return send(payload)
        except LabelingError as exc:
            if "temperature" in str(exc) and payload.get("temperature") != 1.0:
                retry = dict(payload)
                retry["temperature"] = 1.0
                return send(retry)
            raise

    @staticmethod
    def _content_of(data: object) -> str:
        """`choices[0].message.content` из ответа (`reasoning_content` не берём)."""
        if not isinstance(data, dict):
            return ""
        choices = data.get("choices")
        if not isinstance(choices, list) or not choices:
            return ""
        first = choices[0]
        if not isinstance(first, dict):
            return ""
        message = first.get("message")
        if not isinstance(message, dict):
            return ""
        return str(message.get("content") or "")

    @staticmethod
    def extract_label(content: str) -> str:
        """Первая известная метка в тексте ответа; иначе `normal`."""
        lowered = content.strip().lower()
        for label in LABELS:
            if label in lowered:
                return label
        return "normal"


class TextGenerator(Protocol):
    """Контракт генератора: (настроение, seed, попытка) -> текст записи."""

    def generate(self, mood: str, seed: int, attempt: int) -> str: ...


class OllamaGenerator:
    """Генерация дневниковых записей заданного настроения (loopback Ollama).

    Только loopback (`localhost:11434`), без секретов/сети. Длина-подсказка
    циклится по бакетам ADR-002, чтобы получить разброс длин. `seed`+`attempt`
    задают `options.seed` -- при той же модели/промпте прогон воспроизводим.
    """

    URL = OllamaLabeler.URL
    TAGS = OllamaLabeler.TAGS
    DEFAULT_MODEL = OllamaLabeler.DEFAULT_MODEL
    MOOD_PHRASES = {
        "good": "человеку хорошо: он рад, доволен или в приподнятом настроении",
        "normal": "настроение нейтральное и спокойное, обычный ровный день без ярких эмоций",
        "terrible": "человеку плохо: грустно, тяжело, тревожно или он подавлен",
    }
    # Ориентиры длины (циклически) -- покрывают бакеты ADR-002.
    LENGTH_HINTS = (40, 120, 400, 800)

    def __init__(self, model: str = "") -> None:
        self._model = model or os.environ.get("TFD_OLLAMA_MODEL", self.DEFAULT_MODEL)

    @staticmethod
    def available() -> bool:
        return OllamaLabeler.available()

    def generate(self, mood: str, seed: int, attempt: int) -> str:
        phrase = self.MOOD_PHRASES.get(mood, self.MOOD_PHRASES["normal"])
        hint = self.LENGTH_HINTS[attempt % len(self.LENGTH_HINTS)]
        prompt = (
            f"Напиши одну короткую запись в личный дневник на русском языке, где "
            f"{phrase}. Примерная длина — около {hint} символов. Верни только текст "
            f"записи, без кавычек, заголовков и пояснений."
        )
        payload = json.dumps(
            {
                "model": self._model,
                "prompt": prompt + "\n/no_think",
                "stream": False,
                "think": False,
                "options": {"temperature": 0.8, "seed": seed * 100_000 + attempt},
            }
        ).encode("utf-8")
        request = urllib.request.Request(
            self.URL, data=payload, headers={"Content-Type": "application/json"}
        )
        with urllib.request.urlopen(request, timeout=120) as response:
            return str(json.load(response).get("response", "")).strip()


def _make_labeler(provider: str, model: str) -> Labeler | None:
    """Выбирает разметчик по провайдеру; `None` -- недоступен (skip)."""
    if provider == "ollama":
        return OllamaLabeler(model) if OllamaLabeler.available() else None
    if provider == "deepseek":
        return DeepSeekLabeler(model) if DeepSeekLabeler.available() else None
    return GigaChatLabeler() if GigaChatLabeler.available() else None


def label_messages(
    messages: list[Message], labeler: Labeler | None, cache: LabelCache | None = None
) -> list[dict[str, object]]:
    """Размечает сообщения (кэш по sha256). Без labeler -- пустой список (skip)."""
    if labeler is None:
        return []
    cache = cache if cache is not None else LabelCache()
    records: list[dict[str, object]] = []
    for message in messages:
        cached = cache.get(message.sha256)
        label = cached if cached is not None else labeler.label(message.text)
        if cached is None:
            cache.put(message.sha256, label)
        records.append(
            {
                "sha256": message.sha256,
                "text": message.text,
                "length": message.length,
                "bucket": message.bucket,
                "label": label,
            }
        )
    cache.save()
    return records


def synthesize_records(
    generator: TextGenerator,
    per_class: int,
    seed: int = 0,
    max_attempts_factor: int = 3,
) -> list[dict[str, object]]:
    """Сбалансированный эталон: `per_class` уникальных текстов на каждый класс.

    Дубли (по sha256) и пустые тексты отбрасываются; на класс генерируется до
    `per_class` уникальных, но не более `per_class * max_attempts_factor` попыток
    (защита от зацикливания на «пустом» или однообразном генераторе).
    """
    records: list[dict[str, object]] = []
    if per_class <= 0:
        return records
    seen: set[str] = set()
    max_attempts = per_class * max(1, max_attempts_factor)
    for mood in LABELS:
        collected = 0
        attempts = 0
        while collected < per_class and attempts < max_attempts:
            raw = generator.generate(mood, seed, attempts)
            attempts += 1
            text = raw.strip().strip('"').strip()
            if not text:
                continue
            key = sha256_text(text)
            if key in seen:
                continue
            seen.add(key)
            length = len(text)
            records.append(
                {
                    "sha256": key,
                    "text": text,
                    "length": length,
                    "bucket": bucket_of(length),
                    "label": mood,
                    "source": "synthetic",
                }
            )
            collected += 1
    return records


def _bucket_stat(confusion: dict[str, dict[str, int]]) -> dict[str, object]:
    """Считает count/agreement/precision из матрицы ошибок label x pred."""
    count = sum(confusion[label][pred] for label in LABELS for pred in LABELS)
    correct = sum(confusion[label][label] for label in LABELS)
    agreement = correct / count if count else None
    precisions: list[float] = []
    for cls in LABELS:
        predicted = sum(confusion[label][cls] for label in LABELS)
        if predicted:
            precisions.append(confusion[cls][cls] / predicted)
    precision = sum(precisions) / len(precisions) if precisions else None
    return {
        "count": count,
        "agreement": agreement,
        "precision": precision,
        "confusion": confusion,
    }


def evaluate(
    records: list[dict], predictions: dict[str, str]
) -> dict[str, dict[str, object]]:
    """Считает agreement/precision и матрицу ошибок по бакетам (label vs pred).

    records: [{sha256, bucket, label}] -- эталон; predictions: {sha256: pred}.
    """
    empty = {label: {pred: 0 for pred in LABELS} for label in LABELS}
    conf = {
        name: {label: dict(row) for label, row in empty.items()}
        for name, _l, _h in BUCKETS
    }
    overall = {label: dict(row) for label, row in empty.items()}
    for record in records:
        key = record.get("sha256")
        label = record.get("label")
        pred = predictions.get(key) if isinstance(key, str) else None
        if label not in LABELS or pred not in LABELS:
            continue
        bucket = record.get("bucket")
        if bucket in conf:
            conf[bucket][label][pred] += 1
        overall[label][pred] += 1
    report = {name: _bucket_stat(conf[name]) for name, _l, _h in BUCKETS}
    report["overall"] = _bucket_stat(overall)
    return report


def gate(
    report: dict[str, dict[str, object]],
    *,
    threshold: float = GATE_THRESHOLD,
    t0_report: dict[str, dict[str, object]] | None = None,
) -> dict[str, object]:
    """Гейт порога: agreement >= threshold и не хуже T0 на `<=50` (FR-5)."""
    overall = report.get("overall") or {}
    if not overall.get("count"):
        return {
            "passed": False,
            "reason": "нет данных: пустой эталон или нет предсказаний",
        }
    agreement = overall.get("agreement") or 0.0
    if agreement < threshold:
        return {
            "passed": False,
            "reason": f"agreement {agreement:.3f} < {threshold:.2f}",
        }
    if t0_report is not None:
        short = report.get("<=50") or {}
        t0_short = t0_report.get("<=50") or {}
        if short.get("count") and t0_short.get("agreement") is not None:
            if (short.get("agreement") or 0.0) < t0_short["agreement"]:
                sh = short.get("agreement") or 0.0
                return {
                    "passed": False,
                    "reason": f"хуже T0 на <=50: {sh:.3f} < {t0_short['agreement']:.3f}",
                }
    return {"passed": True, "reason": f"agreement {agreement:.3f} >= {threshold:.2f}"}


def _pct(value: object) -> str:
    return "—" if value is None else f"{float(value) * 100:.1f} %"


def report_markdown(report: dict[str, dict[str, object]]) -> str:
    """Markdown-таблица согласия по бакетам."""
    lines = ["## Согласие подсказок с эталоном (по бакетам)", ""]
    lines += ["| Бакет | Записей | Agreement | Precision |", "|---|---:|---:|---:|"]
    for name, _low, _high in BUCKETS:
        stat = report.get(name, {})
        lines.append(
            f"| {name} | {stat.get('count', 0)} | {_pct(stat.get('agreement'))} "
            f"| {_pct(stat.get('precision'))} |"
        )
    overall = report.get("overall", {})
    lines.append(
        f"| всего | {overall.get('count', 0)} | {_pct(overall.get('agreement'))} "
        f"| {_pct(overall.get('precision'))} |"
    )
    return "\n".join(lines) + "\n"


def _verdict_md(verdict: dict[str, object]) -> str:
    status = "PASS" if verdict.get("passed") else "FAIL"
    return f"\n**Гейт пака:** {status} -- {verdict.get('reason', '')}\n"


_EVAL_BEGIN = "<!-- eval:begin -->"
_EVAL_END = "<!-- eval:end -->"


def _write_metrics(path: Path, block: str) -> None:
    """Вставляет/обновляет блок eval в файле (маркеры сохраняют ручные правки вокруг)."""
    existing = path.read_text(encoding="utf-8") if path.is_file() else "# METRICS\n"
    if _EVAL_BEGIN in existing and _EVAL_END in existing:
        head, rest = existing.split(_EVAL_BEGIN, 1)
        _body, tail = rest.split(_EVAL_END, 1)
        new_text = f"{head}{_EVAL_BEGIN}\n{block}{_EVAL_END}{tail}"
    else:
        new_text = f"{existing.rstrip()}\n\n{_EVAL_BEGIN}\n{block}{_EVAL_END}\n"
    path.write_text(new_text, encoding="utf-8")


def _read_jsonl(path: Path) -> list[dict]:
    records: list[dict] = []
    for line in path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if stripped:
            records.append(json.loads(stripped))
    return records


def _read_map(path: Path) -> dict[str, str]:
    """Читает {sha256: метка} из JSON-объекта или JSONL (`pred`/`label`)."""
    text = path.read_text(encoding="utf-8").strip()
    if not text:
        return {}
    if path.suffix == ".json":
        data = json.loads(text)
        if isinstance(data, dict):
            return {str(key): str(value) for key, value in data.items()}
    mapping: dict[str, str] = {}
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        row = json.loads(stripped)
        key = row.get("sha256")
        value = row.get("pred") or row.get("label")
        if key and value:
            mapping[str(key)] = str(value)
    return mapping


def selftest() -> None:
    """Проверки без сети/ключей на фикстурах (паритет с metrics.mjs + логика FR-2..5)."""
    html = (
        '<div class="message service" id="m1"><div class="body details">дата</div></div>'
        '<div class="message default clearfix" id="m2">'
        '<div class="text">Привет<br>мир &amp; друзья</div></div>'
    )
    assert extract_message_texts(html) == ["Привет\nмир & друзья"]

    assert [bucket_of(n) for n in (0, 50, 51, 200, 201, 650, 651)] == [
        "<=50",
        "<=50",
        "51-200",
        "51-200",
        "201-650",
        "201-650",
        ">650",
    ]
    assert to_messages(["👍"])[0].length == 1  # code points, не байты

    pool: list[Message] = []
    for index in range(100):
        pool.extend(
            to_messages([f"t{index}-" + "a" * 10, "b" * 100, "c" * 300, "d" * 800])
        )
    first = stratified_sample(pool, 60, seed=1)
    second = stratified_sample(pool, 60, seed=1)
    assert [m.sha256 for m in first] == [m.sha256 for m in second]
    assert len(first) == 60
    assert {m.bucket for m in first} == {"<=50", "51-200", "201-650", ">650"}
    assert len(stratified_sample(to_messages(["a" * 10, "b" * 20]), 60)) == 2  # дефицит

    messages = to_messages(["рад", "грустно"])
    fake = FakeLabeler({"рад": "good", "грустно": "terrible"})
    cache = LabelCache()
    records = label_messages(messages, fake, cache)
    assert fake.calls == 2 and [r["label"] for r in records] == ["good", "terrible"]
    label_messages(messages, fake, cache)  # повтор из кэша
    assert fake.calls == 2

    saved = os.environ.pop("GIGACHAT_CREDENTIALS", None)
    try:
        assert GigaChatLabeler.available() is False
        assert label_messages(messages, None, cache) == []
    finally:
        if saved is not None:
            os.environ["GIGACHAT_CREDENTIALS"] = saved

    rows = [
        {"sha256": "1", "bucket": "<=50", "label": "good"},
        {"sha256": "2", "bucket": "<=50", "label": "normal"},
        {"sha256": "3", "bucket": "51-200", "label": "terrible"},
        {"sha256": "4", "bucket": ">650", "label": "good"},
    ]
    report = evaluate(rows, {"1": "good", "2": "good", "3": "terrible", "4": "good"})
    assert report["overall"]["count"] == 4
    assert abs((report["overall"]["agreement"] or 0) - 0.75) < 1e-9
    assert report["overall"]["precision"] is not None
    assert gate(report)["passed"] is True

    weak = evaluate(rows, {"1": "good", "2": "terrible", "3": "good", "4": "terrible"})
    assert gate(weak)["passed"] is False
    assert gate(evaluate([], {}))["passed"] is False  # fail-safe на пустом

    t0 = evaluate(rows, {"1": "good", "2": "normal", "3": "terrible", "4": "good"})
    assert gate(report, t0_report=t0)["passed"] is False  # хуже T0 на <=50

    assert "Agreement" in report_markdown(report)

    class _FakeGenerator:
        def __init__(self) -> None:
            self.calls = 0

        def generate(self, mood: str, seed: int, attempt: int) -> str:
            self.calls += 1
            return f"синтетический текст {mood} номер {self.calls}"

    class _EmptyGenerator:
        def generate(self, mood: str, seed: int, attempt: int) -> str:
            return "   "

    synth = synthesize_records(_FakeGenerator(), per_class=3, seed=0)
    assert len(synth) == 9  # по 3 на каждый из 3 классов
    assert {row["label"] for row in synth} == set(LABELS)
    assert all(row["source"] == "synthetic" for row in synth)
    assert len({row["sha256"] for row in synth}) == 9
    assert synth[0]["bucket"] == bucket_of(synth[0]["length"])
    assert synthesize_records(_EmptyGenerator(), per_class=3) == []

    # DeepSeek (PlusVibe): payload/парсинг/availability без сети.
    assert DeepSeekLabeler.extract_label("отлично, good") == "good"
    assert DeepSeekLabeler.extract_label("TERRIBLE") == "terrible"
    assert DeepSeekLabeler.extract_label("без метки") == "normal"
    ds_payload = DeepSeekLabeler().build_payload("тест")
    assert ds_payload["reasoning_effort"] == "none"
    assert ds_payload["temperature"] == 0
    assert ds_payload["model"]
    assert ds_payload["messages"][0]["role"] == "user"  # type: ignore[index]
    saved_key = os.environ.pop("PLUSVIBE_API_KEY", None)
    try:
        assert DeepSeekLabeler.available() is False
        assert _make_labeler("deepseek", "") is None
    finally:
        if saved_key is not None:
            os.environ["PLUSVIBE_API_KEY"] = saved_key

    print("selftest: OK")


def main(argv: list[str] | None = None) -> int:
    """CLI: extract | sample | label | synthesize | evaluate | selftest."""
    args = argv if argv is not None else sys.argv[1:]
    if not args or "--selftest" in args:
        selftest()
        return 0
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    p_extract = sub.add_parser("extract", help="plaintext+бакеты из --corpus")
    p_extract.add_argument("--corpus", required=True, type=Path)
    p_sample = sub.add_parser("sample", help="стратифицированный сэмпл")
    p_sample.add_argument("--corpus", required=True, type=Path)
    p_sample.add_argument("--size", type=int, default=DEFAULT_SAMPLE)
    p_sample.add_argument("--seed", type=int, default=0)
    p_sample.add_argument("--out", type=Path)
    p_label = sub.add_parser("label", help="разметка GigaChat-2")
    p_label.add_argument("--corpus", required=True, type=Path)
    p_label.add_argument("--size", type=int, default=DEFAULT_SAMPLE)
    p_label.add_argument("--seed", type=int, default=0)
    p_label.add_argument("--cache", type=Path)
    p_label.add_argument("--out", required=True, type=Path)
    p_label.add_argument(
        "--provider", choices=["gigachat", "ollama", "deepseek"], default="gigachat"
    )
    p_label.add_argument("--model", default="")
    p_synth = sub.add_parser("synthesize", help="сбалансированный синтетический эталон")
    p_synth.add_argument("--per-class", type=int, default=20)
    p_synth.add_argument("--seed", type=int, default=0)
    p_synth.add_argument("--provider", choices=["ollama"], default="ollama")
    p_synth.add_argument("--model", default="")
    p_synth.add_argument("--out", required=True, type=Path)
    p_eval = sub.add_parser("evaluate", help="оценка + гейт")
    p_eval.add_argument("--labels", required=True, type=Path)
    p_eval.add_argument("--preds", required=True, type=Path)
    p_eval.add_argument("--t0", type=Path)
    p_eval.add_argument("--report", type=Path)
    p_eval.add_argument("--metrics", type=Path)
    p_eval.add_argument("--threshold", type=float, default=GATE_THRESHOLD)
    ns = parser.parse_args(args)

    if ns.command == "extract":
        messages = to_messages(load_html_corpus(ns.corpus))
        counts = {
            name: sum(1 for m in messages if m.bucket == name)
            for name, _l, _h in BUCKETS
        }
        print(
            json.dumps({"count": len(messages), "buckets": counts}, ensure_ascii=False)
        )
        return 0
    if ns.command == "sample":
        messages = stratified_sample(
            to_messages(load_html_corpus(ns.corpus)), ns.size, ns.seed
        )
        payload = [
            {"sha256": m.sha256, "bucket": m.bucket, "length": m.length}
            for m in messages
        ]
        text = json.dumps(payload, ensure_ascii=False, indent=2)
        if ns.out:
            ns.out.write_text(text, encoding="utf-8")
        else:
            print(text)
        return 0
    if ns.command == "label":
        labeler = _make_labeler(ns.provider, ns.model)
        messages = stratified_sample(
            to_messages(load_html_corpus(ns.corpus)), ns.size, ns.seed
        )
        records = label_messages(messages, labeler, LabelCache(ns.cache))
        if not records:
            reason = {
                "ollama": "Ollama недоступен (localhost:11434)",
                "deepseek": "PLUSVIBE_API_KEY не задан",
            }.get(ns.provider, "GIGACHAT_CREDENTIALS не задан")
            print(
                json.dumps({"skipped": True, "provider": ns.provider, "reason": reason})
            )
            return 0
        ns.out.parent.mkdir(parents=True, exist_ok=True)
        ns.out.write_text(
            "\n".join(json.dumps(record, ensure_ascii=False) for record in records),
            encoding="utf-8",
        )
        print(
            json.dumps(
                {"labelled": len(records), "out": str(ns.out)}, ensure_ascii=False
            )
        )
        return 0
    if ns.command == "synthesize":
        generator = OllamaGenerator(ns.model)
        if not OllamaGenerator.available():
            print(
                json.dumps(
                    {
                        "skipped": True,
                        "provider": "ollama",
                        "reason": "Ollama недоступен (localhost:11434)",
                    },
                    ensure_ascii=False,
                )
            )
            return 0
        records = synthesize_records(generator, ns.per_class, ns.seed)
        ns.out.parent.mkdir(parents=True, exist_ok=True)
        ns.out.write_text(
            "\n".join(json.dumps(record, ensure_ascii=False) for record in records),
            encoding="utf-8",
        )
        buckets = {
            name: sum(1 for record in records if record["bucket"] == name)
            for name, _low, _high in BUCKETS
        }
        print(
            json.dumps(
                {
                    "generated": len(records),
                    "per_class": ns.per_class,
                    "buckets": buckets,
                    "out": str(ns.out),
                },
                ensure_ascii=False,
            )
        )
        return 0
    if ns.command == "evaluate":
        records = _read_jsonl(ns.labels)
        report = evaluate(records, _read_map(ns.preds))
        t0_report = evaluate(records, _read_map(ns.t0)) if ns.t0 else None
        verdict = gate(report, threshold=ns.threshold, t0_report=t0_report)
        block = report_markdown(report) + _verdict_md(verdict)
        if ns.report:
            ns.report.write_text(block, encoding="utf-8")
        else:
            print(block)
        if ns.metrics:
            _write_metrics(ns.metrics, block)
        print(json.dumps({"gate": verdict}, ensure_ascii=False))
        return 0 if verdict["passed"] else 1
    return 2


if __name__ == "__main__":
    sys.exit(main())
