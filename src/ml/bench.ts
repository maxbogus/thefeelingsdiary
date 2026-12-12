import type { Engine, EngineRequest } from '@/ml/client';

/**
 * Бенч инференса (TFD-2.5, ADR-002).
 *
 * Фиксирует `t_fixed` и `t_per_token` на длинах 30/170/650/1500 символов:
 * по ним принимается решение о live-подсказках (`t_fixed > 80 мс` → выключены).
 * Чистое ядро — синтетический текст, статистика, МНК-аппроксимация и вердикт —
 * проверяется тестами с фейковым движком; реальный движок (worker + ONNX)
 * подставляет dev-панель `BenchPanel`.
 */

/** Длины из ADR-002, символов. */
export const BENCH_LENGTHS = [30, 170, 650, 1500] as const;

/** Бюджет `t_fixed`: медленнее — live-подсказки выключаются навсегда (ADR-002). */
export const LIVE_HINT_T_FIXED_BUDGET_MS = 80;

/** Сколько прогонов на длину (совпадает с `P95_SAMPLES`). */
export const BENCH_SAMPLES = 5;

/** Рантайм одного прогона: остаток `EngineRequest` без текста. */
export type BenchRequest = Omit<EngineRequest, 'text'>;

export interface BenchLengthResult {
  readonly length: number;
  /** Время инференса (как его отдаёт движок) на каждый прогон, мс. */
  readonly runsMs: readonly number[];
  /** Первый (холодный) прогон. */
  readonly coldMs: number;
  /** Медиана «тёплых» прогонов (все, кроме первого). */
  readonly warmP50Ms: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
}

export interface BenchSummary {
  readonly points: readonly BenchLengthResult[];
  /** Фиксированные накладные на запрос, мс (свободный член аппроксимации). */
  readonly tFixedMs: number;
  /** Стоимость символа, мс/символ (наклон аппроксимации). */
  readonly tPerTokenMs: number;
  /** Вердикт по порогу `t_fixed > 80 мс` (ADR-002). */
  readonly liveHints: boolean;
  readonly reason: string;
}

/** Детерминированный текст ровно из `length` символов (воспроизводимость). */
export function syntheticText(length: number): string {
  if (length <= 0) return '';
  const seed = 'сегодня я чувствую спокойствие и радость от обычного дня ';
  return seed.repeat(Math.ceil(length / seed.length)).slice(0, length);
}

/** Nearest-rank перцентиль по возрастанию; `0` для пустого набора. */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  const index = Math.min(sorted.length - 1, Math.max(0, rank - 1));
  return sorted[index] ?? 0;
}

/**
 * МНК-аппроксимация `y = a + b·x`: `x` — длина в символах, `y` — p50, мс.
 * `a` — `t_fixed`, `b` — `t_per_token`.
 */
export function linearFit(points: readonly { readonly x: number; readonly y: number }[]): {
  readonly intercept: number;
  readonly slope: number;
} {
  const n = points.length;
  if (n === 0) return { intercept: 0, slope: 0 };
  if (n === 1) return { intercept: points[0]?.y ?? 0, slope: 0 };
  const sumX = points.reduce((sum, point) => sum + point.x, 0);
  const sumY = points.reduce((sum, point) => sum + point.y, 0);
  const sumXY = points.reduce((sum, point) => sum + point.x * point.y, 0);
  const sumXX = points.reduce((sum, point) => sum + point.x * point.x, 0);
  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return { intercept: sumY / n, slope: 0 };
  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  return { intercept, slope };
}

/** Вердикт live-подсказок: `t_fixed > 80 мс` → выключены (ADR-002). */
export function decideLiveHints(tFixedMs: number): {
  readonly liveHints: boolean;
  readonly reason: string;
} {
  if (tFixedMs > LIVE_HINT_T_FIXED_BUDGET_MS) {
    return {
      liveHints: false,
      reason: `t_fixed ${tFixedMs.toFixed(1)} мс > ${String(LIVE_HINT_T_FIXED_BUDGET_MS)} мс`,
    };
  }
  return {
    liveHints: true,
    reason: `t_fixed ${tFixedMs.toFixed(1)} мс ≤ ${String(LIVE_HINT_T_FIXED_BUDGET_MS)} мс`,
  };
}

/** Один прогон бенча на заданной длине: `samples` вызовов движка. */
export async function runBenchLength(
  engine: Engine,
  request: BenchRequest,
  length: number,
  samples: number = BENCH_SAMPLES,
): Promise<BenchLengthResult> {
  const text = syntheticText(length);
  const runsMs: number[] = [];
  const runs = Math.max(1, samples);
  for (let index = 0; index < runs; index += 1) {
    const result = await engine({ text, ...request });
    runsMs.push(result.inferMs);
  }
  const coldMs = runsMs[0] ?? 0;
  const warm = runsMs.slice(1);
  return {
    length,
    runsMs,
    coldMs,
    warmP50Ms: warm.length > 0 ? percentile(warm, 50) : coldMs,
    p50Ms: percentile(runsMs, 50),
    p95Ms: percentile(runsMs, 95),
  };
}

/** Полный бенч по всем длинам: точки, `t_fixed`/`t_per_token` и вердикт. */
export async function runBench(
  engine: Engine,
  request: BenchRequest,
  samples: number = BENCH_SAMPLES,
): Promise<BenchSummary> {
  const points: BenchLengthResult[] = [];
  for (const length of BENCH_LENGTHS) {
    points.push(await runBenchLength(engine, request, length, samples));
  }
  const fit = linearFit(points.map((point) => ({ x: point.length, y: point.p50Ms })));
  const decision = decideLiveHints(fit.intercept);
  return {
    points,
    tFixedMs: fit.intercept,
    tPerTokenMs: fit.slope,
    liveHints: decision.liveHints,
    reason: decision.reason,
  };
}

/** Markdown-таблица для `docs/METRICS.md`: вставить замер без ручной правки. */
export function formatBenchMarkdown(
  summary: BenchSummary,
  meta: { readonly date: string; readonly config: string },
): string {
  const header = [
    '| Длина, симв. | cold, мс | warm p50, мс | p50, мс | p95, мс |',
    '|---:|---:|---:|---:|---:|',
  ];
  const rows = summary.points.map(
    (point) =>
      `| ${String(point.length)} | ${point.coldMs.toFixed(1)} | ${point.warmP50Ms.toFixed(1)} | ${point.p50Ms.toFixed(1)} | ${point.p95Ms.toFixed(1)} |`,
  );
  const verdict = summary.liveHints ? 'live-подсказки вкл' : 'live-подсказки выкл';
  return [
    `Конфигурация: ${meta.config} · дата: ${meta.date}`,
    ...header,
    ...rows,
    '',
    `t_fixed = ${summary.tFixedMs.toFixed(1)} мс, t_per_token = ${summary.tPerTokenMs.toFixed(3)} мс/символ`,
    `Вердикт: ${verdict} (${summary.reason})`,
  ].join('\n');
}
