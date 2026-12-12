/**
 * Семантические «похожие записи» и гейт по длине (TFD-2.7).
 *
 * Пак `semantic` (`paraphrase-multilingual-MiniLM-L12-v2`, int8 ≈118 МБ) даёт
 * эмбеддинги для поиска «без общих слов». Но он тяжёлый и полезен только на
 * длинных записях, поэтому:
 *
 * - **гейт по длине**: «похожие» предлагаются только для записей длиной
 *   `≥ SEMANTIC_MIN_CHARS` (200) code points; на коротких — не предлагаются;
 * - **ранжирование**: косинусное сходство + top-k по порогу `minScore`.
 *
 * Модуль чистый (без DOM/сети/весов): эмбеддинги — это `number[]`, которые
 * подставит пайплайн инференса. Решение о включении пака (hit-rate semantic выше
 * лексиконного на ≥200-символьных записях) зафиксировано в
 * `docs/ADR-006-semantic-pack.md`; сейчас пак не включён (нет весов/замера).
 */

/** Минимальная длина записи (code points) для семантических «похожих» (TFD-2.7). */
export const SEMANTIC_MIN_CHARS = 200;

/** Подключается ли запись к семантике: только если длина ≥ `SEMANTIC_MIN_CHARS`. */
export function isSemanticEligible(text: string): boolean {
  return Array.from(text).length >= SEMANTIC_MIN_CHARS;
}

/**
 * Косинусное сходство двух векторов в `[-1, 1]`.
 *
 * Возвращает `0`, если длина не совпадает (несравнимые эмбеддинги) или один из
 * векторов нулевой (норма не определена) — честнее, чем NaN/деление на ноль.
 */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < a.length; index += 1) {
    const av = a[index] ?? 0;
    const bv = b[index] ?? 0;
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/** Кандидат для «похожих»: запись/текст и её эмбеддинг. */
export interface SimilarCandidate {
  readonly id: string;
  readonly text: string;
  readonly embedding: readonly number[];
}

/** Совпадение «похожих»: id кандидата и косинус к запросу. */
export interface SimilarMatch {
  readonly id: string;
  readonly score: number;
}

export interface RankSimilarOptions {
  /** Сколько «похожих» вернуть (по умолчанию 5). */
  readonly k?: number;
  /** Порог косинуса: ниже — не предлагаем (по умолчанию 0.5). */
  readonly minScore?: number;
  /** Минимальная длина кандидата, code points (по умолчанию `SEMANTIC_MIN_CHARS`). */
  readonly minChars?: number;
}

/**
 * Ранжирует кандидатов по косинусу к запросу.
 *
 * Гейт по длине: кандидаты короче `minChars` (200) отбрасываются — на коротких
 * записях «похожие» не предлагаются. Отсекаются score < `minScore`; результат —
 * top-k по убыванию сходства. Чистая и детерминированная: одинаковый вход → тот
 * же порядок (сортировка стабильна по убыванию score).
 */
export function rankSimilar(
  query: readonly number[],
  candidates: readonly SimilarCandidate[],
  options: RankSimilarOptions = {},
): SimilarMatch[] {
  const k = Math.max(0, options.k ?? 5);
  if (k === 0) return [];
  const minScore = options.minScore ?? 0.5;
  const minChars = options.minChars ?? SEMANTIC_MIN_CHARS;

  const matches: SimilarMatch[] = [];
  for (const candidate of candidates) {
    if (Array.from(candidate.text).length < minChars) continue;
    const score = cosineSimilarity(query, candidate.embedding);
    if (score >= minScore) matches.push({ id: candidate.id, score });
  }
  matches.sort((left, right) => right.score - left.score);
  return matches.slice(0, k);
}
