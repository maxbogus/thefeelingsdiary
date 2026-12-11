/**
 * Декларации для `scripts/metrics.mjs` (TFD-1.15). Позволяют TS-тесту
 * `src/ml/metrics.test.ts` импортировать чистые функции скрипта типизированно
 * (для `.mjs` TypeScript ищет именно `*.d.mts`).
 */

export interface StatsPercentiles {
  p50: number;
  p90: number;
  p99: number;
}

export interface StatsBuckets {
  le50: number;
  b51_200: number;
  b201_650: number;
  gt650: number;
}

export interface StatsShare {
  count: number;
  share: number;
}

export interface Stats {
  count: number;
  percentiles: StatsPercentiles;
  min: number;
  max: number;
  mean: number;
  buckets: StatsBuckets;
  totalChars: number;
  totalTokens: number;
  charsPerToken: number;
  below60: StatsShare;
  above2800: StatsShare;
}

export const MODEL_MIN_CHARS: number;
export const CAP_CHARS: number;

export function tokenize(text: string): string[];
export function extractMessageTexts(html: string): string[];
export function computeStats(texts: readonly string[]): Stats;
export function renderMarkdown(stats: Stats, meta: { source: string }): string;
