import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, isMlSettings, loadSettings, saveSettings } from '@/ml/settings';
import { META_KEYS, openTfdDatabase, setMeta } from '@/storage/db';

let counter = 0;
function uniqueDbName(): string {
  counter += 1;
  return `tfd-settings-${String(Date.now())}-${String(counter)}`;
}

describe('MlSettings (TFD-3.4)', () => {
  it('по умолчанию отдаёт DEFAULT_SETTINGS, если ничего не сохранено', async () => {
    const db = await openTfdDatabase(uniqueDbName());
    expect(await loadSettings(db)).toEqual(DEFAULT_SETTINGS);
    db.close();
  });

  it('сохраняет и читает θ и noSuggest (переживает reload)', async () => {
    const db = await openTfdDatabase(uniqueDbName());
    const next = { thresholds: { hi: 0.3, lo: -0.25 }, noSuggest: true };
    await saveSettings(db, next);
    // Повторное открытие той же БД эмулирует reload.
    expect(await loadSettings(db)).toEqual(next);
    db.close();
  });

  it('порченые данные в meta.settings трактуются как отсутствие (default)', async () => {
    const db = await openTfdDatabase(uniqueDbName());
    await setMeta(db, META_KEYS.settings, { thresholds: { hi: 2, lo: -5 }, noSuggest: 'x' });
    expect(await loadSettings(db)).toEqual(DEFAULT_SETTINGS);
    db.close();
  });

  it('isMlSettings отсекает невалидные пороги и типы', () => {
    expect(isMlSettings(DEFAULT_SETTINGS)).toBe(true);
    expect(isMlSettings({ thresholds: { hi: -1, lo: 1 }, noSuggest: false })).toBe(false);
    expect(isMlSettings({ thresholds: { hi: 0, lo: 0 }, noSuggest: false })).toBe(false);
  });
});
