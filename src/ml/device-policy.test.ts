import { describe, expect, it } from 'vitest';
import { makeProbe } from '@/ml/__fixtures__/probe';
import {
  PACK_KINDS,
  decidePackPolicy,
  isDataSaver,
  isWeakDevice,
  packQuotaGate,
  toDeviceProfile,
  type DeviceProfile,
} from '@/ml/device-policy';
import { formatBytes } from '@/storage/quota';

/** Профиль устройства по умолчанию — сильное: 8 ГиБ, 8 ядер, 4g. */
function profile(overrides: Partial<DeviceProfile> = {}): DeviceProfile {
  return {
    deviceMemory: 8,
    hardwareConcurrency: 8,
    saveData: false,
    effectiveType: '4g',
    ...overrides,
  };
}

describe('isWeakDevice (TFD-2.9)', () => {
  it('8 ГиБ / 8 ядер — не слабое', () => {
    expect(isWeakDevice(profile())).toBe(false);
  });

  it('deviceMemory ≤ 4 ГиБ — слабое', () => {
    expect(isWeakDevice(profile({ deviceMemory: 4 }))).toBe(true);
    expect(isWeakDevice(profile({ deviceMemory: 2 }))).toBe(true);
  });

  it('hardwareConcurrency < 4 — слабое', () => {
    expect(isWeakDevice(profile({ hardwareConcurrency: 2 }))).toBe(true);
    expect(isWeakDevice(profile({ hardwareConcurrency: 3 }))).toBe(true);
  });

  it('ровно 4 ядра — ещё не слабое (порог строго < 4)', () => {
    expect(isWeakDevice(profile({ hardwareConcurrency: 4 }))).toBe(false);
  });

  it('неизвестные поля не делают устройство слабым', () => {
    expect(isWeakDevice(profile({ deviceMemory: null, hardwareConcurrency: null }))).toBe(false);
  });
});

describe('isDataSaver (TFD-2.9)', () => {
  it('saveData=true → да', () => {
    expect(isDataSaver(profile({ saveData: true }))).toBe(true);
  });

  it('сеть 2g/3g/slow-2g → да', () => {
    expect(isDataSaver(profile({ effectiveType: 'slow-2g' }))).toBe(true);
    expect(isDataSaver(profile({ effectiveType: '2g' }))).toBe(true);
    expect(isDataSaver(profile({ effectiveType: '3g' }))).toBe(true);
  });

  it('4g без saveData → нет', () => {
    expect(isDataSaver(profile({ effectiveType: '4g', saveData: false }))).toBe(false);
  });

  it('неизвестная сеть и saveData=null → нет (честное «неизвестно»)', () => {
    expect(isDataSaver(profile({ saveData: null, effectiveType: null }))).toBe(false);
  });
});

describe('decidePackPolicy (TFD-2.9)', () => {
  it('сильное устройство — полный набор паков, без предупреждений', () => {
    const policy = decidePackPolicy(profile());
    expect(policy.mode).toBe('full');
    expect(policy.offered).toEqual(['mood', 'semantic', 'emotions', 'multilingual']);
    expect(policy.note).toBeNull();
  });

  it('профиль 4 ГиБ / 2 ядра — тяжёлые паки отсутствуют, остаётся только mood', () => {
    const policy = decidePackPolicy(profile({ deviceMemory: 4, hardwareConcurrency: 2 }));
    expect(policy.mode).toBe('light-only');
    expect(policy.offered).toEqual(['mood']);
    expect(policy.offered).not.toContain('semantic');
    expect(policy.offered).not.toContain('emotions');
    expect(policy.offered).not.toContain('multilingual');
    expect(policy.note).not.toBeNull();
  });

  it('экономия трафика — только правила T0, паков нет', () => {
    const policy = decidePackPolicy(profile({ saveData: true }));
    expect(policy.mode).toBe('rules-only');
    expect(policy.offered).toEqual([]);
    expect(policy.note).not.toBeNull();
  });

  it('saveData важнее слабого железа (rules-only, а не light-only)', () => {
    const policy = decidePackPolicy(profile({ saveData: true, deviceMemory: 2 }));
    expect(policy.mode).toBe('rules-only');
    expect(policy.offered).toEqual([]);
  });

  it('3g важнее слабого железа (rules-only)', () => {
    expect(decidePackPolicy(profile({ effectiveType: '3g', deviceMemory: 2 })).mode).toBe(
      'rules-only',
    );
  });

  it('реестр весов: mood — light, тяжёлые — heavy', () => {
    expect(PACK_KINDS.mood.weight).toBe('light');
    expect(PACK_KINDS.semantic.weight).toBe('heavy');
    expect(PACK_KINDS.emotions.weight).toBe('heavy');
    expect(PACK_KINDS.multilingual.weight).toBe('heavy');
  });
});

describe('toDeviceProfile', () => {
  it('переносит поля профиля из снимка пробы', () => {
    const probe = makeProbe({
      deviceMemory: 4,
      hardwareConcurrency: 2,
      saveData: true,
      effectiveType: '3g',
    });
    expect(toDeviceProfile(probe)).toEqual({
      deviceMemory: 4,
      hardwareConcurrency: 2,
      saveData: true,
      effectiveType: '3g',
    });
  });

  it('сильная проба → режим full', () => {
    expect(decidePackPolicy(toDeviceProfile(makeProbe())).mode).toBe('full');
  });
});

describe('packQuotaGate (TFD-2.9)', () => {
  const pack = 30_000_000; // ~29 МБ

  it('свободно ≥ 2× пака — загрузка разрешена', () => {
    const gate = packQuotaGate(pack, { usage: 10_000_000, quota: 100_000_000 });
    expect(gate.allowed).toBe(true);
    expect(gate.message).toBeNull();
    expect(gate.requiredBytes).toBe(pack * 2);
  });

  it('ровно 2× свободно — граница проходит (>=)', () => {
    // quota 100 МБ, usage 40 МБ → свободно 60 МБ = 2 × 30 МБ.
    const gate = packQuotaGate(pack, { usage: 40_000_000, quota: 100_000_000 });
    expect(gate.allowed).toBe(true);
  });

  it('свободно < 2× пака — блок с объяснением размера и свободного места', () => {
    // quota 100 МБ, usage 90 МБ → свободно 10 МБ < 60 МБ.
    const gate = packQuotaGate(pack, { usage: 90_000_000, quota: 100_000_000 });
    expect(gate.allowed).toBe(false);
    expect(gate.message).toContain(formatBytes(pack));
    expect(gate.message).toContain(formatBytes(10_000_000));
    expect(gate.message).toContain('лёгкими подсказками');
  });

  it('quota неизвестна — не блокируем (нечем доказать нехватку)', () => {
    expect(packQuotaGate(pack, { usage: null, quota: null }).allowed).toBe(true);
    expect(packQuotaGate(pack, { usage: 5_000_000, quota: null }).allowed).toBe(true);
    expect(packQuotaGate(pack, { usage: null, quota: 100_000_000 }).allowed).toBe(true);
  });
});
