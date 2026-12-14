import { describe, expect, it } from 'vitest';
import { openTfdDatabase } from '@/storage/db';
import { DEFAULT_THEME, isTheme, loadTheme, saveTheme } from '@/features/theme/theme';

let counter = 0;

async function setup() {
  counter += 1;
  return openTfdDatabase(`tfd-theme-${String(Date.now())}-${String(counter)}`);
}

describe('isTheme', () => {
  it('принимает light/dark и отвергает остальное', () => {
    expect(isTheme('light')).toBe(true);
    expect(isTheme('dark')).toBe(true);
    expect(isTheme('sepia')).toBe(false);
    expect(isTheme(null)).toBe(false);
    expect(isTheme(undefined)).toBe(false);
  });
});

describe('loadTheme/saveTheme', () => {
  it('по умолчанию — светлая (палитра исходного сайта)', async () => {
    const db = await setup();
    expect(await loadTheme(db)).toBe(DEFAULT_THEME);
    expect(DEFAULT_THEME).toBe('light');
    db.close();
  });

  it('сохраняет и читает тёмную тему', async () => {
    const db = await setup();
    await saveTheme(db, 'dark');
    expect(await loadTheme(db)).toBe('dark');
    db.close();
  });

  it('порченое значение в meta → светлая по умолчанию', async () => {
    const db = await setup();
    await db.put('meta', { key: 'theme', value: 'neon' });
    expect(await loadTheme(db)).toBe('light');
    db.close();
  });
});
