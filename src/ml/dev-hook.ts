import { runBench, type BenchSummary } from '@/ml/bench';
import { analyzeText } from '@/ml/client';
import { createModelEngine } from '@/ml/engine';
import { runtimeForTier } from '@/ml/ladder';
import { ensureMlState } from '@/ml/state';
import { openTfdDatabase } from '@/storage/db';

interface DevWindow {
  __tfdAnalyze?: (text: string) => Promise<unknown>;
  __tfdBench?: (tier: 'T1' | 'T2') => Promise<BenchSummary>;
}

/**
 * Dev-хук (TFD-2.2): в браузере `await window.__tfdAnalyze('текст')` прогоняет
 * анализ по лестнице T2 → T1 → T0 и печатает результат. Только dev-сборка
 * (`main.tsx` импортирует по `import.meta.env.DEV`), в прод не попадает.
 */
export function installDevHook(): void {
  const engine = createModelEngine();
  const win = globalThis as unknown as DevWindow;
  win.__tfdAnalyze = async (text: string) => {
    const db = await openTfdDatabase();
    const state = await ensureMlState(db);
    return analyzeText(text, { tier: state.tier, engine });
  };
  // Браузерный бенч (TFD-2.5.2): прогон runBench на рантайме ступени.
  win.__tfdBench = async (tier: 'T1' | 'T2'): Promise<BenchSummary> => {
    const runtime = runtimeForTier(tier);
    if (runtime.device === null || runtime.dtype === null || runtime.packId === null) {
      throw new Error('ступень T0 не грузит модель');
    }
    return runBench(engine, {
      device: runtime.device,
      dtype: runtime.dtype,
      packId: runtime.packId,
    });
  };
  console.info('[tfd] ML dev hooks: __tfdAnalyze("текст"), __tfdBench("T1"|"T2")');
}
