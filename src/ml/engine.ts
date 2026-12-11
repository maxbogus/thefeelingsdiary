import { createWorkerEngine, type Engine } from '@/ml/client';

/**
 * Собирает реальный `Engine` поверх Web Worker (`worker.ts`).
 *
 * Отдельный модуль, чтобы оркестратор и его юнит-тесты не тянули transformers.js:
 * `new Worker(new URL('./worker.ts', …))` бандлится ленивым чанком только когда
 * этот модуль реально подключён (TFD-2.3 — панель ML у редактора).
 */
export function createModelEngine(): Engine {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  return createWorkerEngine(worker);
}
