/**
 * Обрезка текста под cap модели (TFD-2.2, ADR-002 «Обрезка и провенанс»).
 *
 * Чанкинга нет: 512 токенов покрывают 100% записей. Если текст длиннее cap —
 * берём «начало + конец» (настроение несёт вывод, а не середина) и помечаем
 * `truncated`, чтобы это попало в `Analysis.provenance.truncated`.
 *
 * cap: 2800 символов для rubert-tiny2, 1700 — для мультиязычной модели.
 * Для cap 2800 обрезка даёт ровно «по 1400» символов на голову и хвост.
 */
export const CAP_CHARS = { tiny: 2800, multi: 1700 } as const;

/** Разделитель между началом и концом: видно, что середина выброшена. */
export const TRUNCATE_MARKER = '\n…\n';

export interface TruncateResult {
  /** Текст не длиннее `cap` (без учёта маркера). */
  readonly text: string;
  /** `true` — середина выброшена, это нужно записать в provenance. */
  readonly truncated: boolean;
}

/**
 * Обрезает текст до `cap` символов «начало + конец» по половине.
 *
 * Чистая функция: тот же вход → тот же выход. Маркер `TRUNCATE_MARKER` не
 * входит в `cap` — он только визуально отделяет голову от хвоста.
 */
export function truncateForModel(text: string, cap: number): TruncateResult {
  if (text.length <= cap) return { text, truncated: false };

  const headLength = Math.floor(cap / 2);
  const tailLength = cap - headLength;
  const head = text.slice(0, headLength);
  const tail = text.slice(text.length - tailLength);
  return { text: `${head}${TRUNCATE_MARKER}${tail}`, truncated: true };
}
