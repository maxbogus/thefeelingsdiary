import { describe, expect, it } from 'vitest';
import { MODELS_ORIGIN, PACKS, packUrl } from '@/ml/packs';
import { CAP_CHARS } from '@/ml/truncate';

describe('packs (TFD-2.2)', () => {
  it('URL каталога строится от своего origin', () => {
    expect(MODELS_ORIGIN).toBe('/models');
    expect(packUrl('mood')).toBe('/models/mood');
  });

  it('пак mood — tiny int8/q8 с cap 2800 и зафиксированной ревизией', () => {
    expect(PACKS.mood).toMatchObject({
      manifestDtype: 'int8',
      runtimeDtype: 'q8',
      cap: CAP_CHARS.tiny,
    });
    expect(PACKS.mood.revision).toMatch(/^[0-9a-f]{40}$/);
  });

  it('пак mood-fp16 — fp16 для WebGPU', () => {
    expect(PACKS['mood-fp16']).toMatchObject({ manifestDtype: 'fp16', runtimeDtype: 'fp16' });
  });
});
