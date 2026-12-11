import { analyzeText } from '@/ml/client';
import { createModelEngine } from '@/ml/engine';
import { ensureMlState } from '@/ml/state';
import { openTfdDatabase } from '@/storage/db';

interface DevWindow {
  __tfdAnalyze?: (text: string) => Promise<unknown>;
}

/**
 * Dev-хук (TFD-2.2): в браузере `await window.__tfdAnalyze('текст')` прогоняет
 * анализ по лестнице T2 → T1 → T0 и печатает результат. Только dev-сборка
 * (`main.tsx` импортирует по `import.meta.env.DEV`), в прод не попадает.
 */
export function installDevHook(): void {
  const engine = createModelEngine();
  (globalThis as unknown as DevWindow).__tfdAnalyze = async (text: string) => {
    const db = await openTfdDatabase();
    const state = await ensureMlState(db);
    return analyzeText(text, { tier: state.tier, engine });
  };
  console.info('[tfd] ML dev hook: await window.__tfdAnalyze("текст")');
}
