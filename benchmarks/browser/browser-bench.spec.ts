import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { env } from 'node:process';
import { test } from '@playwright/test';

/**
 * Браузерный бенч инференса (TFD-2.5.2).
 *
 * Гоняет dev-приложение, вызывает `window.__tfdBench` (dev-хук) на ступени
 * T1 (WASM q8) и, если доступен WebGPU, T2 (fp16). Пишет JSON с
 * t_fixed/t_per_token/points — сверка с Python-замером и порогом live-подсказок.
 */

interface BenchHooks {
  __tfdBench?: (tier: 'T1' | 'T2') => Promise<unknown>;
}

interface BenchRun {
  readonly tier: string;
  readonly summary?: unknown;
  readonly error?: string;
}

const OUT = env.BENCH_OUT ?? 'bench-results/browser.json';

test('браузерный бенч WASM q8 (+ WebGPU fp16 если есть)', async ({ page }) => {
  test.setTimeout(300_000);

  await page.goto('/');
  // Ждём dev-хук `__tfdBench` (ставится динамическим импортом в main.tsx).
  await page.waitForFunction(
    () => typeof (globalThis as BenchHooks).__tfdBench === 'function',
    undefined,
    { timeout: 60_000 },
  );

  const hasGpu = await page.evaluate(() => 'gpu' in navigator);
  const runtimes: ('T1' | 'T2')[] = ['T1'];
  if (hasGpu) runtimes.push('T2');

  const results: BenchRun[] = [];
  for (const tier of runtimes) {
    try {
      const summary = await page.evaluate(
        (t) => (globalThis as BenchHooks).__tfdBench?.(t) ?? null,
        tier,
      );
      results.push({ tier, summary });
    } catch (error) {
      // Headless-WebGPU часто без fp16 — фиксируем сбой тира, не роняя прогон.
      results.push({ tier, error: error instanceof Error ? error.message : String(error) });
    }
  }

  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(results, null, 2), 'utf8');
});
