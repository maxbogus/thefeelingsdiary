import type { IDBPDatabase } from 'idb';
import { z } from 'zod';
import { META_KEYS, getMeta, setMeta, type TfdDatabase } from '@/storage/db';
import { DEFAULT_THRESHOLDS } from '@/ml/rules/t0';

/**
 * Настройки ML на устройстве (TFD-3.4).
 *
 * Хранятся в `meta.settings`, переживают перезапуск и миграцию схемы. Здесь —
 * только то, чего нет в согласии (TFD-2.3): пороги θ_hi/θ_lo оценки T0 и режим
 * «не предлагать». Вкл/выкл паков остаётся в `consent.ts` (не дублируем).
 *
 * θ_hi > 0 и θ_lo < 0: `total > hi` → good, `total < lo` → terrible, иначе normal
 * (`src/ml/rules/t0.ts`). Схема не даёт перевернуть знаки и выйти за [−1, 1].
 */
export const MlSettingsSchema = z.object({
  thresholds: z.object({
    hi: z.number().gt(0).max(1),
    lo: z.number().lt(0).min(-1),
  }),
  noSuggest: z.boolean(),
});
export type MlSettings = z.infer<typeof MlSettingsSchema>;

/** Значения по умолчанию — совпадают с `DEFAULT_THRESHOLDS` T0 и «подсказывать». */
export const DEFAULT_SETTINGS: MlSettings = {
  thresholds: { ...DEFAULT_THRESHOLDS },
  noSuggest: false,
};

/** Guard для границы чтения из IndexedDB. */
export function isMlSettings(value: unknown): value is MlSettings {
  return MlSettingsSchema.safeParse(value).success;
}

/** Читает настройки; отсутствие/порча → значения по умолчанию. */
export async function loadSettings(db: IDBPDatabase<TfdDatabase>): Promise<MlSettings> {
  const stored = await getMeta<unknown>(db, META_KEYS.settings);
  const parsed = MlSettingsSchema.safeParse(stored);
  return parsed.success ? parsed.data : DEFAULT_SETTINGS;
}

/** Валидирует и сохраняет настройки (бросает на невалидных — это баг вызывающего). */
export async function saveSettings(
  db: IDBPDatabase<TfdDatabase>,
  settings: MlSettings,
): Promise<void> {
  const parsed = MlSettingsSchema.parse(settings);
  await setMeta(db, META_KEYS.settings, parsed);
}
