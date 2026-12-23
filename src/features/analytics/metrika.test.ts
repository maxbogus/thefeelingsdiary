import { afterEach, describe, expect, it } from 'vitest';
import { loadMetrika } from '@/features/analytics/metrika';
import { revokeMetrika } from '@/features/analytics/consent';

afterEach(() => {
  revokeMetrika();
});

describe('loadMetrika', () => {
  it('инжектит тег Метрики со ссылкой на tag.js', () => {
    loadMetrika('12345');
    const script = document.querySelector('script[data-tfd-metrika]');
    expect(script).not.toBeNull();
    expect(script?.getAttribute('src')).toContain('mc.yandex.ru/metrika/tag.js');
  });

  it('идемпотентен: повторный вызов не дублирует тег', () => {
    loadMetrika('12345');
    loadMetrika('12345');
    expect(document.querySelectorAll('script[data-tfd-metrika]')).toHaveLength(1);
  });

  it('пустой счётчик — ничего не подключает', () => {
    loadMetrika('   ');
    expect(document.querySelector('script[data-tfd-metrika]')).toBeNull();
  });
});
