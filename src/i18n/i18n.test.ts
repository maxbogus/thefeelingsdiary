import { afterEach, describe, expect, it, vi } from 'vitest';
import { openTfdDatabase } from '@/storage/db';
import {
  DEFAULT_LOCALE,
  getLocale,
  isLocale,
  loadLocale,
  plural,
  saveLocale,
  setLocale,
  subscribeLocale,
  t,
} from '@/i18n';
import { groupByDay, monthLabel } from '@/entities/entry/group';
import { emptyDoc, type Entry } from '@/entities/entry/schema';
import { periodLabel } from '@/entities/entry/filter';
import { moodLabel } from '@/features/mood/moods';

let counter = 0;

async function setup() {
  counter += 1;
  return openTfdDatabase(`tfd-i18n-${String(Date.now())}-${String(counter)}`);
}

afterEach(() => {
  setLocale(DEFAULT_LOCALE);
});

describe('isLocale', () => {
  it('принимает ru/en и отвергает остальное', () => {
    expect(isLocale('ru')).toBe(true);
    expect(isLocale('en')).toBe(true);
    expect(isLocale('de')).toBe(false);
    expect(isLocale(null)).toBe(false);
  });
});

describe('loadLocale/saveLocale', () => {
  it('по умолчанию — русская', async () => {
    const db = await setup();
    expect(await loadLocale(db)).toBe('ru');
    db.close();
  });

  it('сохраняет и читает английскую', async () => {
    const db = await setup();
    await saveLocale(db, 'en');
    expect(await loadLocale(db)).toBe('en');
    db.close();
  });

  it('порченое значение → русская', async () => {
    const db = await setup();
    await db.put('meta', { key: 'locale', value: 'klingon' });
    expect(await loadLocale(db)).toBe('ru');
    db.close();
  });
});

describe('t', () => {
  it('возвращает русскую строку по умолчанию и английскую после переключения', () => {
    expect(t('app.tabs.diary')).toBe('Дневник');
    setLocale('en');
    expect(t('app.tabs.diary')).toBe('Diary');
  });

  it('подставляет параметры', () => {
    expect(t('app.notice.migrationApplied', { count: 3 })).toBe(
      'Перенесено записей: 3. Старые данные не тронуты.',
    );
    setLocale('en');
    expect(t('app.notice.migrationApplied', { count: 3 })).toBe(
      'Entries migrated: 3. Old data left untouched.',
    );
  });

  it('оставляет плейсхолдер, если параметр не передан', () => {
    expect(t('app.notice.importFailed')).toContain('{errors}');
  });
});

describe('plural', () => {
  const ruForms = {
    one: '{n} запись',
    few: '{n} записи',
    many: '{n} записей',
    other: '{n} записи',
  };

  it('русские формы', () => {
    expect(plural(1, ruForms, 'ru')).toBe('1 запись');
    expect(plural(3, ruForms, 'ru')).toBe('3 записи');
    expect(plural(5, ruForms, 'ru')).toBe('5 записей');
    expect(plural(21, ruForms, 'ru')).toBe('21 запись');
  });

  it('английские формы', () => {
    const enForms = { one: '{n} entry', other: '{n} entries' };
    expect(plural(1, enForms, 'en')).toBe('1 entry');
    expect(plural(3, enForms, 'en')).toBe('3 entries');
  });
});

describe('setLocale', () => {
  it('применяет язык к <html lang> и уведомляет подписчиков', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeLocale(listener);

    setLocale('en');
    expect(getLocale()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(listener).toHaveBeenCalledTimes(1);

    // Повторный выбор той же локали не дёргает подписчиков.
    setLocale('en');
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    setLocale('ru');
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('английская локализация после переключения', () => {
  it('месяцы, настроения и периоды переводятся', () => {
    setLocale('en');
    expect(monthLabel(new Date(2026, 11, 7))).toBe('December 2026');
    expect(moodLabel('good')).toBe('Good');
    expect(moodLabel('terrible')).toBe('Bad');
    expect(periodLabel('month')).toBe('This month');
    expect(t('list.empty')).toBe('No entries yet. Create your first entry.');
  });

  it('группировка по дням подписывает «Сегодня»/«Вчера» на английском', () => {
    setLocale('en');
    const makeEntry = (id: string, createdAt: string): Entry => ({
      id,
      createdAt,
      updatedAt: createdAt,
      title: id,
      mood: 'good',
      doc: emptyDoc(),
      text: '',
    });
    const now = new Date(2026, 5, 15, 12);
    const groups = groupByDay(
      [
        makeEntry('today', new Date(2026, 5, 15, 9).toISOString()),
        makeEntry('yesterday', new Date(2026, 5, 14, 9).toISOString()),
      ],
      now,
    );
    expect(groups.map((group) => group.label)).toEqual(['Today', 'Yesterday']);
  });
});
