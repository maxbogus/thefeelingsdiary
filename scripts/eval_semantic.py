#!/usr/bin/env python3
"""Бенч semantic vs lexical на реальном корпусе (TFD-2.7, ADR-006).

Задача: для «незнакомого» запроса — парафраза реального сообщения другими словами —
найти исходное сообщение в пуле кандидатов. Проверяет то, чего не умеет подстрочный
поиск: «находит запись без общих слов».

Методы:
- lexical (старый, src/entities/entry/search.ts): normalise lower/ё→е + подстрока;
  справочно — Jaccard по токенам.
- semantic (новый): эмбеддинги paraphrase-multilingual-MiniLM-L12-v2
  (sentence-transformers), косинус, top-k.

Метрика — доля запросов, где эталон найден: lexical — бинарно (hit/нет),
semantic — recall@1/5/10 + MRR. Всё офлайн: Ollama и корпус локально, веса модели
скачиваются один раз в кэш HF.

Пример:
    /home/maxbogus/Repositories/telegram-chat-analysis/.venv/bin/python \
        scripts/eval_semantic.py --corpus ~/Repositories/telegram-chat-analysis/data/raw \
        --pairs 50 --pool 3000 --seed 0 --out bench-results/semantic-eval.md
"""

from __future__ import annotations

import argparse
import json
import random
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ml_eval import load_html_corpus, to_messages  # noqa: E402

OLLAMA_URL = "http://localhost:11434/api/generate"
OLLAMA_TAGS = "http://localhost:11434/api/tags"
WORD_RE = re.compile(r"[\wё-]+", re.UNICODE)


def normalize(text: str) -> str:
    """Нормализация как в search.ts: нижний регистр + «ё» → «е»."""
    return text.lower().replace("ё", "е")


def tokens(text: str) -> set[str]:
    return {match.group(0) for match in WORD_RE.finditer(normalize(text))}


def jaccard(a: set[str], b: set[str]) -> float:
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


def ollama_available() -> bool:
    try:
        urllib.request.urlopen(OLLAMA_TAGS, timeout=2).close()
        return True
    except (urllib.error.URLError, OSError):
        return False


def paraphrase(text: str, model: str, timeout: int = 120) -> str:
    """Переписывает текст другими словами через Ollama (loopback, temperature 0)."""
    prompt = (
        "Перепиши суть текста другими словами в 2–4 предложениях. Сохрани смысл, "
        "но замени лексику синонимами и перестрой фразы. Верни только переписанный "
        "текст, без пояснений и заголовков.\n\n"
        f"Текст:\n{text}"
    )
    if "qwen3" in model:
        prompt += "\n/no_think"
    payload = {"model": model, "prompt": prompt, "stream": False, "options": {"temperature": 0}}
    request = urllib.request.Request(
        OLLAMA_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        data = json.loads(response.read().decode("utf-8"))
    return str(data.get("response", "")).strip()


def load_cache(path: Path) -> dict[str, str]:
    if path.is_file():
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            return {}
    return {}


def save_cache(path: Path, cache: dict[str, str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(cache, ensure_ascii=False, indent=2), encoding="utf-8")

def ollama_embed(texts, model, batch=64, timeout=180):
    """Эмбеддинги через Ollama /api/embed (loopback), с L2-нормировкой (cosine = dot)."""
    import numpy as np

    vectors = []
    for start in range(0, len(texts), batch):
        chunk = texts[start : start + batch]
        payload = {"model": model, "input": chunk}
        request = urllib.request.Request(
            "http://localhost:11434/api/embed",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(request, timeout=timeout) as response:
            data = json.loads(response.read().decode("utf-8"))
        vectors.extend(data["embeddings"])
    arr = np.asarray(vectors, dtype="float32")
    norms = np.linalg.norm(arr, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    return arr / norms


def build_pairs(messages, pairs, pool, seed, model, cache, cache_path=None):
    """Готовит M пар (эталон->парафраз) и пул кандидатов (эталоны + дистракторы)."""
    unique = {}
    for message in messages:
        if message.length >= 200 and message.text.strip() and message.sha256 not in unique:
            unique[message.sha256] = message
    ordered = sorted(unique.values(), key=lambda message: message.sha256)
    rng = random.Random(seed)
    rng.shuffle(ordered)

    golds = ordered[:pairs]
    distractors = ordered[pairs : pairs + max(0, pool - pairs)]
    candidates = golds + distractors

    items = []
    for index, gold in enumerate(golds):
        if gold.sha256 in cache:
            query = cache[gold.sha256]
        else:
            query = paraphrase(gold.text, model)
            cache[gold.sha256] = query
            if cache_path is not None:
                save_cache(cache_path, cache)
        items.append({"index": index, "gold": gold, "query": query})
    return items, candidates


def evaluate(items, candidates, encode):
    """Считает recall@k/MRR для semantic и hit-rate для lexical на одних парах."""
    import numpy as np

    q = np.asarray(encode([i["query"] for i in items]), dtype="float32")
    c = np.asarray(encode([x.text for x in candidates]), dtype="float32")

    ks = (1, 5, 10)
    semantic_hits = {k: 0 for k in ks}
    reciprocal = 0.0
    lexical_substring_hits = 0
    lexical_jaccard_hits = 0
    overlaps = []
    counted = 0

    for item in items:
        if not item["query"]:
            continue
        counted += 1
        gold = item["gold"]
        query = item["query"]

        sims = c @ q[item["index"]]
        order = list(np.argsort(-sims))
        rank = order.index(item["index"]) + 1
        for k in ks:
            if rank <= k:
                semantic_hits[k] += 1
        reciprocal += 1.0 / rank

        if normalize(query) in normalize(gold.text):
            lexical_substring_hits += 1
        overlap = jaccard(tokens(query), tokens(gold.text))
        overlaps.append(overlap)
        if overlap >= 0.3:
            lexical_jaccard_hits += 1

    n = max(1, counted)
    return {
        "n": counted,
        "pool": len(candidates),
        "avg_overlap": sum(overlaps) / len(overlaps) if overlaps else 0.0,
        "semantic_recall": {k: semantic_hits[k] / n for k in ks},
        "semantic_mrr": reciprocal / n,
        "lexical_substring": lexical_substring_hits / n,
        "lexical_jaccard": lexical_jaccard_hits / n,
    }

def report_md(result, model):
    recall = result["semantic_recall"]
    verdict = (
        "semantic выше lexical → по гейту ADR-006 пак включаем"
        if recall[5] > max(result["lexical_substring"], result["lexical_jaccard"])
        else "semantic не выше lexical → по гейту ADR-006 пак не включаем"
    )
    return "\n".join(
        [
            "## Semantic vs lexical на реальном корпусе (TFD-2.7)",
            "",
            f"- Модель эмбеддингов: `{model}`",
            f"- Запросов (пар эталон→парафраз): **{result['n']}**, пул: **{result['pool']}**",
            f"- Средний Jaccard(парафраз, эталон): **{result['avg_overlap']:.3f}** (ниже = «незнакомее»)",
            "",
            "| Метод | hit-rate / recall@k |",
            "|---|---:|",
            f"| lexical · подстрока (search.ts) | {result['lexical_substring'] * 100:.1f} % |",
            f"| lexical · Jaccard ≥ 0.3 | {result['lexical_jaccard'] * 100:.1f} % |",
            f"| semantic · recall@1 | {recall[1] * 100:.1f} % |",
            f"| semantic · recall@5 | {recall[5] * 100:.1f} % |",
            f"| semantic · recall@10 | {recall[10] * 100:.1f} % |",
            "",
            f"**MRR@pool (semantic):** {result['semantic_mrr']:.3f}",
            "",
            f"**Вердикт (recall@5 vs lexical):** {verdict}",
        ]
    )


def main(argv=None):
    parser = argparse.ArgumentParser(description="Semantic vs lexical бенч (TFD-2.7)")
    parser.add_argument("--corpus", required=True, type=Path)
    parser.add_argument("--pairs", type=int, default=50)
    parser.add_argument("--pool", type=int, default=3000)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--min-chars", type=int, default=200)
    parser.add_argument("--model", default="sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2")
    parser.add_argument("--provider", choices=["ollama", "st"], default="ollama")
    parser.add_argument("--embed-model", default="bge-m3")
    parser.add_argument("--ollama-model", default="qwen3:8b")
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--cache", type=Path, default=Path("eval-cache/semantic-paraphrase.json"))
    parser.add_argument("--out", type=Path, default=Path("bench-results/semantic-eval.md"))
    args = parser.parse_args(argv)

    if not ollama_available():
        print(json.dumps({"skipped": True, "reason": "Ollama недоступен (localhost:11434)"}))
        return 0

    print(f"[semantic] корпус: {args.corpus}", flush=True)
    messages = to_messages(load_html_corpus(args.corpus))
    print(f"[semantic] сообщений ≥{args.min_chars}: {len(messages)}", flush=True)

    cache = load_cache(args.cache)
    print(f"[semantic] парафраз {args.pairs} эталонов (Ollama {args.ollama_model})…", flush=True)
    items, candidates = build_pairs(
        [m for m in messages if m.length >= args.min_chars],
        args.pairs, args.pool, args.seed, args.ollama_model, cache, args.cache,
    )
    save_cache(args.cache, cache)

    if args.provider == "st":
        print(f"[semantic] эмбеддинги ST {args.model} (первый раз — скачивание)…", flush=True)
        from sentence_transformers import SentenceTransformer

        st = SentenceTransformer(args.model, device=args.device)

        def encode(texts):
            return st.encode(texts, normalize_embeddings=True, show_progress_bar=False)
    else:
        print(f"[semantic] эмбеддинги via Ollama {args.embed_model}…", flush=True)

        def encode(texts):
            return ollama_embed(texts, args.embed_model)

    result = evaluate(items, candidates, encode)

    used_model = args.embed_model if args.provider == "ollama" else args.model
    block = report_md(result, used_model)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(block + "\n", encoding="utf-8")
    print(block)
    print(json.dumps({"result": result}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
