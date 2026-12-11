import { describe, expect, it } from 'vitest';
import { CAP_CHARS, TRUNCATE_MARKER, truncateForModel } from '@/ml/truncate';

describe('truncateForModel (TFD-2.2, ADR-002)', () => {
  it('короткий текст не трогает', () => {
    expect(truncateForModel('короткая запись', CAP_CHARS.tiny)).toEqual({
      text: 'короткая запись',
      truncated: false,
    });
  });

  it('на границе cap не обрезает', () => {
    const text = 'x'.repeat(CAP_CHARS.tiny);
    expect(truncateForModel(text, CAP_CHARS.tiny)).toEqual({ text, truncated: false });
  });

  it('сверх cap режет «начало + конец» ровно по cap и помечает truncated', () => {
    const text = 'a'.repeat(CAP_CHARS.tiny) + 'СЕРЕДИНА' + 'z'.repeat(1000);
    const result = truncateForModel(text, CAP_CHARS.tiny);

    expect(result.truncated).toBe(true);
    expect(result.text.startsWith('a'.repeat(20))).toBe(true);
    expect(result.text.endsWith('z'.repeat(20))).toBe(true);
    expect(result.text).toContain(TRUNCATE_MARKER);
    // Голова + хвост = ровно cap (маркер не в счёт).
    expect(result.text.length).toBe(CAP_CHARS.tiny + TRUNCATE_MARKER.length);
  });

  it('для мультиязычного cap 1700 сумма тоже равна cap', () => {
    const text = 'Q'.repeat(CAP_CHARS.multi + 100);
    const result = truncateForModel(text, CAP_CHARS.multi);

    expect(result.truncated).toBe(true);
    expect(result.text.length).toBe(CAP_CHARS.multi + TRUNCATE_MARKER.length);
  });
});
