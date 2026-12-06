import { describe, expect, it } from 'vitest';
import { moodFromLegacyColor } from '@/features/migration/legacy-mood';

describe('moodFromLegacyColor', () => {
  it('переводит enum темы старого сайта', () => {
    expect(moodFromLegacyColor('green')).toEqual({ kind: 'mapped', mood: 'good' });
    expect(moodFromLegacyColor('yellow')).toEqual({ kind: 'mapped', mood: 'normal' });
    expect(moodFromLegacyColor('red')).toEqual({ kind: 'mapped', mood: 'terrible' });
  });

  it('принимает алиасы подписей и hex-значения', () => {
    expect(moodFromLegacyColor('Good')).toEqual({ kind: 'mapped', mood: 'good' });
    expect(moodFromLegacyColor('TERRIBLE')).toEqual({ kind: 'mapped', mood: 'terrible' });
    expect(moodFromLegacyColor('Normal')).toEqual({ kind: 'mapped', mood: 'normal' });
    expect(moodFromLegacyColor('#A3D84D')).toEqual({ kind: 'mapped', mood: 'good' });
    expect(moodFromLegacyColor('#e9c056')).toEqual({ kind: 'mapped', mood: 'normal' });
    expect(moodFromLegacyColor('#F66C63')).toEqual({ kind: 'mapped', mood: 'terrible' });
    expect(moodFromLegacyColor('  green  ')).toEqual({ kind: 'mapped', mood: 'good' });
  });

  it('null, пустая строка и отсутствие значения — «не выбрано»', () => {
    expect(moodFromLegacyColor(null)).toEqual({ kind: 'empty' });
    expect(moodFromLegacyColor(undefined)).toEqual({ kind: 'empty' });
    expect(moodFromLegacyColor('   ')).toEqual({ kind: 'empty' });
  });

  it('неизвестное значение не угадывает, а возвращает как есть', () => {
    expect(moodFromLegacyColor('pink')).toEqual({ kind: 'unknown', raw: 'pink' });
  });
});
