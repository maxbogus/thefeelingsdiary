import type { IDBPDatabase } from 'idb';
import { z } from 'zod';
import { META_KEYS, getMeta, setMeta, type TfdDatabase } from '@/storage/db';
import {
  MlProbeSchema,
  MlTierSchema,
  decideTier,
  readCapabilities,
  type MlProbe,
} from '@/ml/probe';

/**
 * Состояние ML на устройстве (TFD-1.12, ADR-002).
 *
 * Победитель capability probe запоминается в `meta.mlState` ОДИН раз: повторный
 * запуск читает решение и не переигрывает пробу — `requestAdapter()` и
 * микробенчмарк не бесплатны и не должны гоняться на каждом старте
 * (`mlState.downgraded` фиксирует причину спуска навсегда).
 */
export const MlStateSchema = z.object({
  tier: MlTierSchema,
  /** Причина спуска с T2; `null` — устройство прошло по высшей ступени. */
  downgraded: z.string().nullable(),
  /** Полный снимок пробы — источник чисел для dev-панели. */
  probe: MlProbeSchema,
  /** Когда решение было принято (ISO 8601). */
  decidedAt: z.string().min(1),
});
export type MlState = z.infer<typeof MlStateSchema>;

/** Guard для границы чтения из IndexedDB (как `isEntry` для записей). */
export function isMlState(value: unknown): value is MlState {
  return MlStateSchema.safeParse(value).success;
}

/** Читает сохранённое состояние; порченые данные трактуются как отсутствие. */
export async function loadMlState(db: IDBPDatabase<TfdDatabase>): Promise<MlState | undefined> {
  const stored = await getMeta<unknown>(db, META_KEYS.mlState);
  if (stored === undefined) return undefined;
  const parsed = MlStateSchema.safeParse(stored);
  return parsed.success ? parsed.data : undefined;
}

export async function saveMlState(db: IDBPDatabase<TfdDatabase>, state: MlState): Promise<void> {
  await setMeta(db, META_KEYS.mlState, state);
}

export interface EnsureMlStateOptions {
  /** Инъекция пробы для тестов; по умолчанию — реальный `readCapabilities`. */
  readonly probe?: () => Promise<MlProbe>;
  /** Часы для `decidedAt`; в тестах — фиксированная дата. */
  readonly now?: () => Date;
}

/**
 * Возвращает сохранённое состояние ML или, если его ещё нет, проводит пробу
 * ровно один раз и сохраняет результат.
 *
 * Гарантия «не переигрываем»: при наличии валидного `meta.mlState` функция
 * не вызывает `probe` вовсе.
 */
export async function ensureMlState(
  db: IDBPDatabase<TfdDatabase>,
  options: EnsureMlStateOptions = {},
): Promise<MlState> {
  const existing = await loadMlState(db);
  if (existing !== undefined) return existing;

  const probe = options.probe ?? readCapabilities;
  const now = options.now ?? (() => new Date());
  const measured = await probe();
  const { tier, downgraded } = decideTier(measured);
  const state: MlState = {
    tier,
    downgraded,
    probe: measured,
    decidedAt: now().toISOString(),
  };
  await saveMlState(db, state);
  return state;
}
