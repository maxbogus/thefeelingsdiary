import type { IDBPDatabase } from 'idb';
import { z } from 'zod';
import { META_KEYS, getMeta, setMeta, type TfdDatabase } from '@/storage/db';

/**
 * Согласие на локальный ML-анализ (TFD-2.3).
 *
 * `granted` — можно поднимать воркер и качать веса; `refused` — пользователь
 * отказался (веса не грузятся); `disabled` — выключил после включения. Хранится
 * в `meta.mlConsent` и переживает перезапуск.
 */
export const MlConsentSchema = z.enum(['granted', 'refused', 'disabled']);
export type MlConsent = z.infer<typeof MlConsentSchema>;

/** Читает согласие; отсутствие/мусор → `undefined` (ещё не спрашивали). */
export async function loadConsent(db: IDBPDatabase<TfdDatabase>): Promise<MlConsent | undefined> {
  const stored = await getMeta<unknown>(db, META_KEYS.mlConsent);
  const parsed = MlConsentSchema.safeParse(stored);
  return parsed.success ? parsed.data : undefined;
}

export async function saveConsent(
  db: IDBPDatabase<TfdDatabase>,
  consent: MlConsent,
): Promise<void> {
  await setMeta(db, META_KEYS.mlConsent, consent);
}
