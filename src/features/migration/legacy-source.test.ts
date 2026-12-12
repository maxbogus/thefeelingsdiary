import { describe, expect, it, vi } from 'vitest';
import {
  LEGACY_BACKUP_URL,
  LEGACY_ORIGIN,
  LEGACY_STORAGE_KEY,
  isForeignOrigin,
  parseLegacyPayload,
  readLegacyFromStorage,
} from '@/features/migration/legacy-source';

const validEntry = {
  color: 'green',
  id: 0,
  content: JSON.stringify({
    blocks: [{ key: 'a4cvk', text: 'hello', type: 'unstyled', depth: 0 }],
    entityMap: {},
  }),
  created: 'Mon Dec 07 2026 00:20:04 GMT+0300 (Moscow Standard Time)',
  title: 'Запись',
};

function fakeStorage(initial: Record<string, string>, options: { readOnlyError?: boolean } = {}) {
  const map = new Map(Object.entries(initial));
  const writes: string[] = [];
  const storage = {
    getItem: (key: string) => {
      if (options.readOnlyError === true) throw new Error('access denied');
      return map.get(key) ?? null;
    },
    setItem: (key: string, value: string) => {
      writes.push(key);
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size;
    },
  };
  return { storage: storage as Storage, writes };
}

describe('parseLegacyPayload', () => {
  it('принимает массив записей', () => {
    const result = parseLegacyPayload(JSON.stringify([validEntry]));

    expect(result.status).toBe('ok');
    expect(result.entries).toHaveLength(1);
    expect(result.raw).toBe(JSON.stringify([validEntry]));
    expect(result.issues).toEqual([]);
  });

  it('принимает обёртку { entries: [...] }', () => {
    const result = parseLegacyPayload(JSON.stringify({ entries: [validEntry] }));

    expect(result.status).toBe('ok');
    expect(result.entries).toHaveLength(1);
  });

  it('пустая строка и пустой массив — это «нет данных», а не ошибка', () => {
    expect(parseLegacyPayload('   ').status).toBe('empty');
    const emptyArray = parseLegacyPayload('[]');
    expect(emptyArray.status).toBe('empty');
    expect(emptyArray.raw).toBe('[]');
  });

  it('битый JSON даёт invalid и объяснение', () => {
    const result = parseLegacyPayload('{oops');

    expect(result.status).toBe('invalid');
    expect(result.entries).toEqual([]);
    expect(result.issues[0]).toContain('JSON не разбирается');
  });

  it('чужая структура даёт invalid с перечнем проблем', () => {
    const result = parseLegacyPayload(JSON.stringify([{ foo: 1 }]));

    expect(result.status).toBe('invalid');
    expect(result.issues.length).toBeGreaterThan(0);
  });
});

describe('readLegacyFromStorage', () => {
  it('читает ключ entries и возвращает сырую строку', () => {
    const raw = JSON.stringify([validEntry]);
    const { storage, writes } = fakeStorage({ [LEGACY_STORAGE_KEY]: raw });

    const result = readLegacyFromStorage(storage);

    expect(result.status).toBe('ok');
    expect(result.raw).toBe(raw);
    expect(writes).toEqual([]); // ничего не пишем
  });

  it('без ключа возвращает empty', () => {
    const { storage } = fakeStorage({});
    expect(readLegacyFromStorage(storage).status).toBe('empty');
  });

  it('без localStorage сообщает об этом в issues', () => {
    vi.stubGlobal('localStorage', undefined);

    const result = readLegacyFromStorage();

    expect(result.status).toBe('empty');
    expect(result.issues.length).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });

  it('не падает, если доступ к localStorage запрещён', () => {
    const { storage } = fakeStorage({}, { readOnlyError: true });
    const result = readLegacyFromStorage(storage);

    expect(result.status).toBe('empty');
    expect(result.issues[0]).toContain('localStorage');
  });
});

describe('isForeignOrigin', () => {
  it('родной origin и его варианты', () => {
    expect(isForeignOrigin('https://thefeelingsdiary.ru')).toBe(false);
    expect(isForeignOrigin('http://localhost:5173')).toBe(true);
    expect(isForeignOrigin('https://www.thefeelingsdiary.ru')).toBe(true);
    expect(isForeignOrigin('http://thefeelingsdiary.ru')).toBe(true);
  });
});

describe('LEGACY_BACKUP_URL', () => {
  it('ведёт на страницу бэкапа старой версии (тот же origin)', () => {
    expect(LEGACY_BACKUP_URL).toBe('https://thefeelingsdiary.ru/backup');
    expect(LEGACY_BACKUP_URL.startsWith(LEGACY_ORIGIN)).toBe(true);
  });
});
