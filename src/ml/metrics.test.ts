import { describe, expect, it } from 'vitest';
import { computeStats, extractMessageTexts, tokenize } from '../../scripts/metrics.mjs';

/**
 * Тесты корпусной статистики (TFD-1.15). Проверяют чистые функции скрипта
 * `scripts/metrics.mjs`: детерминизм, извлечение текста из Telegram-HTML и
 * метрики длин/токенов. Сам корпус (приватный) в тестах не участвует.
 */
describe('corpus metrics (TFD-1.15)', () => {
  it('токенизатор повторяет textTokens: нижний регистр, ё→е, без пунктуации', () => {
    expect(tokenize('Ёлки, ПАЛКИ! 42')).toEqual(['елки', 'палки', '42']);
  });

  it('извлекает text-блоки и пропускает service-сообщения', () => {
    const html =
      '<div class="message service" id="message-1"><div class="body details">дата</div></div>' +
      '<div class="message default clearfix" id="message1">' +
      '<div class="from_name">A</div><div class="text">Привет<br>мир &amp; друзья</div></div>' +
      '<div class="message default clearfix joined" id="message2">' +
      '<div class="text bold">второе</div></div>';
    expect(extractMessageTexts(html)).toEqual(['Привет\nмир & друзья', 'второе']);
  });

  it('считает перцентили, бакеты и симв/токен детерминированно', () => {
    const texts = [
      'а'.repeat(10),
      'а'.repeat(50),
      'а'.repeat(60),
      'б'.repeat(100),
      'в'.repeat(300),
      'г'.repeat(700),
    ];
    const stats = computeStats(texts);

    expect(stats.count).toBe(6);
    expect(stats.percentiles).toEqual({ p50: 60, p90: 700, p99: 700 });
    expect(stats.buckets).toEqual({ le50: 2, b51_200: 2, b201_650: 1, gt650: 1 });
    expect(stats.below60).toEqual({ count: 2, share: 2 / 6 });
    expect(stats.above2800).toEqual({ count: 0, share: 0 });
    expect(stats.min).toBe(10);
    expect(stats.max).toBe(700);
    expect(stats.charsPerToken).toBeCloseTo(1220 / 6, 5);

    expect(computeStats(texts)).toEqual(stats);
  });

  it('бросает на пустом корпусе', () => {
    expect(() => computeStats([])).toThrow(/пустой корпус/);
  });
});
