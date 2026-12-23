import { afterEach, describe, expect, it, vi } from 'vitest';
import { openTfdDatabase } from '@/storage/db';
import {
  DEFAULT_THEME,
  applyTheme,
  isTheme,
  loadTheme,
  resolveTheme,
  saveTheme,
  systemPrefersDark,
  watchSystemTheme,
} from '@/features/theme/theme';

let counter = 0;

async function setup() {
  counter += 1;
  return openTfdDatabase(`tfd-theme-${String(Date.now())}-${String(counter)}`);
}

/** Ставит фейковый matchMedia; возвращает управление его состоянием и слушателями. */
function stubMatchMedia(matches: boolean) {
  const listeners: ((event: MediaQueryListEvent) => void)[] = [];
  const fake = {
    matches,
    media: '(prefers-color-scheme: dark)',
    onchange: null,
    addEventListener: (_type: string, callback: (event: MediaQueryListEvent) => void) => {
      listeners.push(callback);
    },
    removeEventListener: (_type: string, callback: (event: MediaQueryListEvent) => void) => {
      const index = listeners.indexOf(callback);
      if (index !== -1) listeners.splice(index, 1);
    },
    dispatchEvent: () => true,
  };
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(fake));
  return {
    listeners,
    setMatches(next: boolean) {
      fake.matches = next;
      for (const listener of [...listeners]) {
        listener({ matches: next } as MediaQueryListEvent);
      }
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('isTheme', () => {
  it('принимает light/dark/system и отвергает остальное', () => {
    expect(isTheme('light')).toBe(true);
    expect(isTheme('dark')).toBe(true);
    expect(isTheme('system')).toBe(true);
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

  it('сохраняет и читает системную тему', async () => {
    const db = await setup();
    await saveTheme(db, 'system');
    expect(await loadTheme(db)).toBe('system');
    db.close();
  });

  it('порченое значение в meta → светлая по умолчанию', async () => {
    const db = await setup();
    await db.put('meta', { key: 'theme', value: 'neon' });
    expect(await loadTheme(db)).toBe('light');
    db.close();
  });
});

describe('resolveTheme', () => {
  it('system следует prefersDark', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });

  it('явный выбор не зависит от системной настройки', () => {
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('dark', true)).toBe('dark');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('light', false)).toBe('light');
  });
});

describe('systemPrefersDark/applyTheme', () => {
  it('без matchMedia system резолвится в светлую', () => {
    // В jsdom matchMedia не реализован — дефолт безопасный.
    vi.stubGlobal('matchMedia', undefined);
    expect(systemPrefersDark()).toBe(false);
    applyTheme('system');
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('system + тёмная системная настройка → data-theme=dark', () => {
    stubMatchMedia(true);
    applyTheme('system');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('явная тема ставится в data-theme независимо от системы', () => {
    stubMatchMedia(true);
    applyTheme('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    applyTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});

describe('watchSystemTheme', () => {
  it('подписывается на change, сообщает prefersDark и отписывается', () => {
    const media = stubMatchMedia(false);
    const onChange = vi.fn();
    const stop = watchSystemTheme(onChange);

    media.setMatches(true);
    expect(onChange).toHaveBeenCalledWith(true);

    stop();
    expect(media.listeners).toHaveLength(0);
  });

  it('без matchMedia возвращает безопасную отписку', () => {
    vi.stubGlobal('matchMedia', undefined);
    const stop = watchSystemTheme(vi.fn());
    expect(() => {
      stop();
    }).not.toThrow();
  });
});
