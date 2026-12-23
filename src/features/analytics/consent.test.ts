import { describe, expect, it } from 'vitest';
import { openTfdDatabase } from '@/storage/db';
import {
  isAnalyticsConsent,
  loadAnalyticsConsent,
  revokeMetrika,
  saveAnalyticsConsent,
} from '@/features/analytics/consent';

let counter = 0;

async function setup() {
  counter += 1;
  return openTfdDatabase(`tfd-analytics-${String(Date.now())}-${String(counter)}`);
}

describe('isAnalyticsConsent', () => {
  it('принимает granted/denied и отвергает остальное', () => {
    expect(isAnalyticsConsent('granted')).toBe(true);
    expect(isAnalyticsConsent('denied')).toBe(true);
    expect(isAnalyticsConsent('maybe')).toBe(false);
    expect(isAnalyticsConsent(null)).toBe(false);
    expect(isAnalyticsConsent(undefined)).toBe(false);
  });
});

describe('loadAnalyticsConsent/saveAnalyticsConsent', () => {
  it('по умолчанию ещё не спрашивали (undefined)', async () => {
    const db = await setup();
    expect(await loadAnalyticsConsent(db)).toBeUndefined();
    db.close();
  });

  it('сохраняет и читает решение', async () => {
    const db = await setup();
    await saveAnalyticsConsent(db, 'granted');
    expect(await loadAnalyticsConsent(db)).toBe('granted');
    db.close();
  });

  it('порченое значение в meta → undefined', async () => {
    const db = await setup();
    await db.put('meta', { key: 'analyticsConsent', value: 'nonsense' });
    expect(await loadAnalyticsConsent(db)).toBeUndefined();
    db.close();
  });
});

describe('revokeMetrika', () => {
  it('удаляет скрипт Метрики, куки _ym_* и записи localStorage', () => {
    document.cookie = '_ym_uid=123; path=/';
    document.cookie = 'other=keep; path=/';
    const script = document.createElement('script');
    script.setAttribute('data-tfd-metrika', 'true');
    document.head.appendChild(script);
    localStorage.setItem('_ym_uid', '123');
    localStorage.setItem('ym:keep', '1');
    localStorage.setItem('other', 'keep');

    revokeMetrika();

    expect(document.querySelector('script[data-tfd-metrika]')).toBeNull();
    expect(document.cookie).not.toContain('_ym_uid');
    expect(document.cookie).toContain('other=keep');
    expect(localStorage.getItem('_ym_uid')).toBeNull();
    expect(localStorage.getItem('ym:keep')).toBeNull();
    expect(localStorage.getItem('other')).toBe('keep');

    // Уборка за собой: чужая кука/ключ не должны течь в следующие тесты.
    document.cookie = 'other=; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    localStorage.removeItem('other');
  });
});
