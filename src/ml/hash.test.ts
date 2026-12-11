import { describe, expect, it } from 'vitest';
import { sha256Hex } from '@/ml/hash';

describe('sha256Hex (TFD-2.4)', () => {
  it('детерминирован и даёт 64 hex-символа', async () => {
    const first = await sha256Hex('хороший день');
    const second = await sha256Hex('хороший день');
    expect(first).toBe(second);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
  });

  it('разный текст → разный хэш', async () => {
    expect(await sha256Hex('хорошо')).not.toBe(await sha256Hex('плохо'));
  });

  it('«ё» и эмодзи хэшируются стабильно (UTF-8)', async () => {
    expect(await sha256Hex('ёжик 🦔')).toBe(await sha256Hex('ёжик 🦔'));
    expect(await sha256Hex('ёжик')).not.toBe(await sha256Hex('ежик'));
  });
});
