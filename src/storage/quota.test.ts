import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  QUOTA_MESSAGE,
  StorageQuotaError,
  describeStorage,
  formatBytes,
  isQuotaExceededError,
  requestPersistence,
  withQuotaGuard,
} from '@/storage/quota';

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubNavigator(storage: unknown): void {
  vi.stubGlobal('navigator', { storage });
}

describe('isQuotaExceededError', () => {
  it('узнаёт DOMException по имени и по коду', () => {
    expect(isQuotaExceededError(new DOMException('full', 'QuotaExceededError'))).toBe(true);
    expect(isQuotaExceededError(new DOMException('full', 'NS_ERROR_DOM_QUOTA_REACHED'))).toBe(true);
  });

  it('не считает переполнением другие ошибки', () => {
    expect(isQuotaExceededError(new DOMException('nope', 'NotFoundError'))).toBe(false);
    expect(isQuotaExceededError(new TypeError('nope'))).toBe(false);
    expect(isQuotaExceededError(null)).toBe(false);
    expect(isQuotaExceededError('QuotaExceededError')).toBe(false);
  });

  it('узнаёт ошибку-объект с name без DOMException (Safari/старые движки)', () => {
    expect(isQuotaExceededError({ name: 'QuotaExceededError' })).toBe(true);
  });
});

describe('describeStorage', () => {
  it('возвращает пустые поля, если Storage API недоступен', async () => {
    vi.stubGlobal('navigator', {});
    await expect(describeStorage()).resolves.toEqual({ usage: null, quota: null, percent: null });
  });

  it('считает заполнение в процентах', async () => {
    stubNavigator({ estimate: () => Promise.resolve({ usage: 25, quota: 100 }) });
    await expect(describeStorage()).resolves.toEqual({ usage: 25, quota: 100, percent: 25 });
  });

  it('не падает, если estimate отвергнут', async () => {
    stubNavigator({ estimate: () => Promise.reject(new Error('nope')) });
    await expect(describeStorage()).resolves.toEqual({ usage: null, quota: null, percent: null });
  });
});

describe('requestPersistence', () => {
  it('возвращает false без Storage API', async () => {
    vi.stubGlobal('navigator', {});
    await expect(requestPersistence()).resolves.toBe(false);
  });

  it('не вызывает persist, если данные уже защищены', async () => {
    const persist = vi.fn(() => Promise.resolve(true));
    stubNavigator({ persisted: () => Promise.resolve(true), persist });

    await expect(requestPersistence()).resolves.toBe(true);
    expect(persist).not.toHaveBeenCalled();
  });

  it('возвращает результат persist', async () => {
    stubNavigator({ persist: () => Promise.resolve(true) });
    await expect(requestPersistence()).resolves.toBe(true);
  });

  it('возвращает false, если persist упал', async () => {
    stubNavigator({ persist: () => Promise.reject(new Error('denied')) });
    await expect(requestPersistence()).resolves.toBe(false);
  });
});

describe('withQuotaGuard', () => {
  it('пропускает результат операции', async () => {
    await expect(withQuotaGuard(() => Promise.resolve(42))).resolves.toBe(42);
  });

  it('превращает переполнение квоты в StorageQuotaError с оценкой места', async () => {
    stubNavigator({ estimate: () => Promise.resolve({ usage: 90, quota: 100 }) });

    const error = await withQuotaGuard(() =>
      Promise.reject(new DOMException('full', 'QuotaExceededError')),
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(StorageQuotaError);
    expect((error as StorageQuotaError).message).toBe(QUOTA_MESSAGE);
    expect((error as StorageQuotaError).estimate).toEqual({ usage: 90, quota: 100, percent: 90 });
  });

  it('пробрасывает прочие ошибки как есть', async () => {
    const failure = new TypeError('disk on fire');
    await expect(withQuotaGuard(() => Promise.reject(failure))).rejects.toBe(failure);
  });
});

describe('formatBytes', () => {
  it('форматирует байты, килобайты и мегабайты', () => {
    expect(formatBytes(null)).toBe('—');
    expect(formatBytes(512)).toBe('512 Б');
    expect(formatBytes(1536)).toBe('1.5 КБ');
    expect(formatBytes(1468006)).toBe('1.4 МБ');
    expect(formatBytes(15 * 1024 * 1024)).toBe('15 МБ');
  });
});
