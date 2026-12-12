import { z } from 'zod';
import { describeStorage } from '@/storage/quota';

/**
 * Capability probe: проверка возможностей устройства ДО загрузки весов
 * (TFD-1.12, ADR-002 «Детекторы»).
 *
 * Модуль намеренно не тянет ML-рантайм и веса — только `navigator`-API и
 * микробенчмарк. Результат (`MlProbe`) скармливается чистой `decideTier`,
 * которая выводит ступень T2/T1/T0 и причину спуска.
 */

/** Ступень compute-лестницы (ADR-002). */
export const MlTierSchema = z.enum(['T2', 'T1', 'T0']);
export type MlTier = z.infer<typeof MlTierSchema>;

/**
 * Сырые замеры и флаги устройства. `null` — API недоступен в этом окружении
 * (jsdom, старый браузер); это не ошибка, а честное «неизвестно».
 */
export const MlProbeSchema = z.object({
  /** `navigator.gpu` есть и `requestAdapter()` вернул живой адаптер. */
  gpu: z.boolean(),
  /** Время микробенчмарка (мс) на 128³×20; `null` — замер не удался. */
  matmulMs: z.number().nullable(),
  /** `navigator.deviceMemory`, ГиБ. */
  deviceMemory: z.number().nullable(),
  /** `navigator.hardwareConcurrency`. */
  hardwareConcurrency: z.number().nullable(),
  /** `navigator.connection.saveData`. */
  saveData: z.boolean().nullable(),
  /** `navigator.connection.effectiveType` (2g/3g/4g…). */
  effectiveType: z.string().nullable(),
  /** `navigator.storage.estimate()` — занято, байт. */
  storageUsage: z.number().nullable(),
  /** `navigator.storage.estimate()` — лимит, байт. */
  storageQuota: z.number().nullable(),
});
export type MlProbe = z.infer<typeof MlProbeSchema>;

/** Пороги из ADR-002 «Детекторы». */
export const MATMUL_FAST_MS = 80;
export const MATMUL_SLOW_MS = 250;
export const LOW_MEMORY_GIB = 4;
export const FEW_CORES = 4;

const MATMUL_SIZE = 128;
const MATMUL_ITERATIONS = 20;
export const SLOW_NETWORKS: ReadonlySet<string> = new Set(['slow-2g', '2g', '3g']);

/**
 * Минимальные типы API, которых нет в `lib.dom.d.ts` (WebGPU,
 * NetworkInformation, deviceMemory). Все поля опциональны — так `navigator`
 * безопасно приводится к этому виду в любом окружении.
 */
interface GpuLike {
  requestAdapter(): Promise<unknown>;
}

export interface ProbeNavigator {
  gpu?: GpuLike;
  deviceMemory?: number;
  hardwareConcurrency?: number;
  connection?: { saveData?: boolean; effectiveType?: string };
}

/** Читает глобальный `navigator`; в браузере и jsdom он всегда есть. */
function probeNavigator(): ProbeNavigator {
  return globalThis.navigator;
}

/**
 * Есть ли рабочий WebGPU: мало проверить `navigator.gpu`, нужен живой
 * `requestAdapter()` — он может вернуть `null` (нет адаптера / запрещено)
 * или бросить исключение.
 */
export async function detectWebGpu(nav: ProbeNavigator = probeNavigator()): Promise<boolean> {
  const gpu = nav.gpu;
  if (gpu === undefined || typeof gpu.requestAdapter !== 'function') return false;
  try {
    const adapter = await gpu.requestAdapter();
    return adapter !== null && adapter !== undefined;
  } catch {
    return false;
  }
}

/** PRNG с фиксированным зерном: бенчмарк должен быть воспроизводимым. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Классическое «C = A·B» над `Float32Array` — ядро микробенчмарка. */
function matmul(a: Float32Array, b: Float32Array, c: Float32Array, size: number): void {
  for (let i = 0; i < size; i += 1) {
    const row = i * size;
    for (let j = 0; j < size; j += 1) {
      let sum = 0;
      for (let k = 0; k < size; k += 1) {
        sum += (a[row + k] ?? 0) * (b[k * size + j] ?? 0);
      }
      c[row + j] = sum;
    }
  }
}

/**
 * Микробенчмарк «wasm-matmul 128³×20» (ADR-002).
 *
 * Пока `onnxruntime-web` не подключён (это TFD-2.1), меряем CPU-матмул на
 * `Float32Array` как прокси: он отражает скорость ядра, по которой и решается
 * ступень. После TFD-2.1 бенчмарк заменяется на реальный WASM-матмул, пороги
 * перекалибровываются в TFD-2.5. Возвращает суммарное время в миллисекундах;
 * `null` — замер не удался.
 */
export function benchmarkMatmul(
  size: number = MATMUL_SIZE,
  iterations: number = MATMUL_ITERATIONS,
): Promise<number | null> {
  try {
    if (size <= 0 || iterations <= 0) return Promise.resolve(null);

    const a = new Float32Array(size * size);
    const b = new Float32Array(size * size);
    const c = new Float32Array(size * size);
    const random = mulberry32(0x9e3779b9);
    for (let index = 0; index < a.length; index += 1) {
      a[index] = random() * 2 - 1;
      b[index] = random() * 2 - 1;
    }

    // Прогрев: первый проход JIT-компилирует цикл; иначе разовая цена попадёт
    // в измерение.
    matmul(a, b, c, size);
    let sink = c[0] ?? 0;

    const start = performance.now();
    for (let iteration = 0; iteration < iterations; iteration += 1) {
      matmul(a, b, c, size);
      sink += c[0] ?? 0;
    }
    const elapsed = performance.now() - start;

    // Результат должен «утечь» наружу, иначе JIT вправе выбросить всю работу.
    if (!Number.isFinite(sink)) return Promise.resolve(null);
    return Promise.resolve(elapsed);
  } catch {
    return Promise.resolve(null);
  }
}

/**
 * Собирает все детекторы в один снимок. Медленная часть (матмул) блокирует
 * поток, поэтому `Promise.all` здесь — про удобство, а не про параллелизм.
 */
export async function readCapabilities(): Promise<MlProbe> {
  const nav = probeNavigator();
  const [gpu, matmulMs, storage] = await Promise.all([
    detectWebGpu(nav),
    benchmarkMatmul(),
    describeStorage(),
  ]);
  const connection = nav.connection;
  return {
    gpu,
    matmulMs,
    deviceMemory: nav.deviceMemory ?? null,
    hardwareConcurrency: nav.hardwareConcurrency ?? null,
    saveData: connection?.saveData ?? null,
    effectiveType: connection?.effectiveType ?? null,
    storageUsage: storage.usage,
    storageQuota: storage.quota,
  };
}

export interface TierDecision {
  readonly tier: MlTier;
  /**
   * Причина спуска с T2; `null` — устройство прошло по высшей ступени.
   * Значения: `save-data`, `network-slow`, `benchmark-failed`, `matmul-slow`,
   * `low-memory`, `few-cores`, `no-webgpu`, `matmul-mid`.
   */
  readonly downgraded: string | null;
}

/**
 * Чистое решение по снимку пробы (ADR-002 «Детекторы»).
 *
 * Порядок важен: сначала «нельзя качать веса» (T0), затем «только tiny-пак»
 * (T1), и только если всё сложилось — T2. Первое сработавшее условие задаёт
 * и ступень, и причину.
 */
export function decideTier(probe: MlProbe): TierDecision {
  // T0: экономия трафика или медленная сеть — веса качать нельзя.
  if (probe.saveData === true) return { tier: 'T0', downgraded: 'save-data' };
  if (probe.effectiveType !== null && SLOW_NETWORKS.has(probe.effectiveType)) {
    return { tier: 'T0', downgraded: 'network-slow' };
  }
  // T0: бенчмарк не отработал или устройство слишком медленное — не докажем
  // скорость, значит безопасный дефолт «правила вместо модели».
  if (probe.matmulMs === null) return { tier: 'T0', downgraded: 'benchmark-failed' };
  if (probe.matmulMs > MATMUL_SLOW_MS) return { tier: 'T0', downgraded: 'matmul-slow' };

  // T1-ограничения: тянем только tiny-пак, без GPU fp16.
  if (probe.deviceMemory !== null && probe.deviceMemory <= LOW_MEMORY_GIB) {
    return { tier: 'T1', downgraded: 'low-memory' };
  }
  if (probe.hardwareConcurrency !== null && probe.hardwareConcurrency < FEW_CORES) {
    return { tier: 'T1', downgraded: 'few-cores' };
  }
  if (!probe.gpu) return { tier: 'T1', downgraded: 'no-webgpu' };
  if (probe.matmulMs >= MATMUL_FAST_MS) return { tier: 'T1', downgraded: 'matmul-mid' };

  // Всё сложилось: WebGPU есть, устройство быстрое и не урезано.
  return { tier: 'T2', downgraded: null };
}
