import type { MlProbe } from '@/ml/probe';

/**
 * Базовый «здоровый» снимок пробы для тестов TFD-1.12: быстрое устройство с
 * WebGPU и хорошей сетью. Отдельные поля переопределяются через `overrides`.
 */
export function makeProbe(overrides: Partial<MlProbe> = {}): MlProbe {
  return {
    gpu: true,
    matmulMs: 40,
    deviceMemory: 8,
    hardwareConcurrency: 8,
    saveData: false,
    effectiveType: '4g',
    storageUsage: 1_000_000,
    storageQuota: 100_000_000,
    ...overrides,
  };
}
