import { useState, type ReactElement } from 'react';
import { formatBenchMarkdown, runBench, type BenchRequest, type BenchSummary } from '@/ml/bench';
import { runtimeForTier } from '@/ml/ladder';

/**
 * Dev-панель бенча инференса (TFD-2.5). Рендерится только в dev (`import.meta.env.DEV`),
 * поэтому в прод-бандл не попадает. Гоняет `runBench` на рантаймах лестницы
 * (WASM/q8 и, если есть, WebGPU/fp16), показывает таблицу и даёт скопировать
 * Markdown для `docs/METRICS.md`. Веса и ONNX-воркер грузятся лениво.
 */

interface BenchRow {
  readonly label: string;
  readonly summary: BenchSummary;
}

interface BenchRunOutcome {
  readonly rows: readonly BenchRow[];
  readonly errors: readonly string[];
}

function requestForTier(tier: 'T1' | 'T2'): BenchRequest | null {
  const runtime = runtimeForTier(tier);
  if (runtime.device === null || runtime.dtype === null || runtime.packId === null) return null;
  return { device: runtime.device, dtype: runtime.dtype, packId: runtime.packId };
}

export function BenchPanel(): ReactElement {
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<BenchRunOutcome | null>(null);
  const [copied, setCopied] = useState(false);

  const run = async (): Promise<void> => {
    setBusy(true);
    setCopied(false);
    try {
      const { createModelEngine } = await import('@/ml/engine');
      const engine = createModelEngine();
      const configs: { readonly label: string; readonly request: BenchRequest }[] = [];
      const wasm = requestForTier('T1');
      if (wasm !== null) configs.push({ label: 'WASM q8 (T1)', request: wasm });
      const gpu = requestForTier('T2');
      if ('gpu' in navigator && gpu !== null) {
        configs.push({ label: 'WebGPU fp16 (T2)', request: gpu });
      }

      const rows: BenchRow[] = [];
      const errors: string[] = [];
      for (const config of configs) {
        try {
          rows.push({ label: config.label, summary: await runBench(engine, config.request) });
        } catch (failure) {
          errors.push(`${config.label}: ${failure instanceof Error ? failure.message : 'ошибка'}`);
        }
      }
      setOutcome({ rows, errors });
    } catch (failure) {
      setOutcome({
        rows: [],
        errors: [failure instanceof Error ? failure.message : 'движок не поднялся'],
      });
    } finally {
      setBusy(false);
    }
  };

  const copyMarkdown = async (): Promise<void> => {
    if (outcome === null) return;
    const date = new Date().toISOString().slice(0, 10);
    const md = outcome.rows
      .map((row) => formatBenchMarkdown(row.summary, { date, config: row.label }))
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
    } catch {
      console.log(md);
    }
  };

  return (
    <aside className="dev-panel" aria-label="ML bench">
      <details>
        <summary className="dev-panel__title">
          Бенч инференса (TFD-2.5)
          {outcome === null || outcome.rows.length === 0
            ? ''
            : ` · ${outcome.rows
                .map((row) => (row.summary.liveHints ? `${row.label}: вкл` : `${row.label}: выкл`))
                .join(', ')}`}
        </summary>
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() => {
            void run();
          }}
        >
          {busy ? 'Считаю 30/170/650/1500…' : 'Прогнать бенч'}
        </button>
        {outcome !== null && outcome.rows.length > 0 ? (
          <button
            type="button"
            className="link"
            onClick={() => {
              void copyMarkdown();
            }}
          >
            {copied ? 'Скопировано' : 'Скопировать Markdown'}
          </button>
        ) : null}
        {outcome !== null
          ? outcome.errors.map((message) => (
              <p key={message} role="alert">
                {message}
              </p>
            ))
          : null}
        {outcome !== null
          ? outcome.rows.map((row) => (
              <div key={row.label}>
                <h4>{row.label}</h4>
                <table>
                  <thead>
                    <tr>
                      <th>Длина</th>
                      <th>cold</th>
                      <th>warm p50</th>
                      <th>p50</th>
                      <th>p95</th>
                    </tr>
                  </thead>
                  <tbody>
                    {row.summary.points.map((point) => (
                      <tr key={point.length}>
                        <td>{point.length}</td>
                        <td>{point.coldMs.toFixed(1)}</td>
                        <td>{point.warmP50Ms.toFixed(1)}</td>
                        <td>{point.p50Ms.toFixed(1)}</td>
                        <td>{point.p95Ms.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p>
                  t_fixed = {row.summary.tFixedMs.toFixed(1)} мс · t_per_token ={' '}
                  {row.summary.tPerTokenMs.toFixed(3)} мс/символ ·{' '}
                  {row.summary.liveHints ? 'live-подсказки вкл' : 'live-подсказки выкл'}
                </p>
              </div>
            ))
          : null}
      </details>
    </aside>
  );
}
