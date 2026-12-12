import { FEW_CORES, LOW_MEMORY_GIB, SLOW_NETWORKS, type MlProbe } from '@/ml/probe';
import { formatBytes } from '@/storage/quota';

/**
 * Политика слабых устройств (TFD-2.9, ADR-002 «Детекторы»).
 *
 * Поверх compute-лестницы (`decideTier`) решает, какие паки моделей вообще
 * предлагать на конкретном устройстве. Мотив — не показывать модель, которую
 * устройство не потянет, и не качать веса на экономии трафика:
 *
 * - слабое железо (`deviceMemory ≤ 4` ГиБ или `< 4` ядер) — тяжёлые паки
 *   (semantic, emotions, multilingual) скрыты, остаётся лёгкий `mood`;
 * - экономия трафика (`saveData`) или медленная сеть (2G/3G) — только правила
 *   T0, паки не загружаются;
 * - свободного места меньше 2× размера пака — загрузка блокируется с
 *   объяснением размера и свободного места.
 *
 * Все решения чистые: на вход — профиль устройства и размер пака, без запросов
 * к браузеру. Тексты предупреждений информативные, без давления.
 */

/** Категория пака модели. */
export type PackCategory = 'mood' | 'semantic' | 'emotions' | 'multilingual';

/** Вес пака: `light` тянется на слабом устройстве, `heavy` — нет. */
export type PackWeight = 'light' | 'heavy';

export interface PackKind {
  readonly category: PackCategory;
  readonly weight: PackWeight;
}

/** Реестр категорий паков — единственный источник их веса. */
export const PACK_KINDS: Readonly<Record<PackCategory, PackKind>> = {
  mood: { category: 'mood', weight: 'light' },
  semantic: { category: 'semantic', weight: 'heavy' },
  emotions: { category: 'emotions', weight: 'heavy' },
  multilingual: { category: 'multilingual', weight: 'heavy' },
};

const ALL_CATEGORIES = Object.keys(PACK_KINDS) as PackCategory[];

/** Минимальный профиль устройства: подмножество `MlProbe`, нужное политике. */
export interface DeviceProfile {
  readonly deviceMemory: number | null;
  readonly hardwareConcurrency: number | null;
  readonly saveData: boolean | null;
  readonly effectiveType: string | null;
}

/** Выделяет поля профиля из снимка пробы. */
export function toDeviceProfile(probe: MlProbe): DeviceProfile {
  return {
    deviceMemory: probe.deviceMemory,
    hardwareConcurrency: probe.hardwareConcurrency,
    saveData: probe.saveData,
    effectiveType: probe.effectiveType,
  };
}

/** Слабое железо: мало памяти или мало ядер (ADR-002). */
export function isWeakDevice(profile: DeviceProfile): boolean {
  const lowMemory = profile.deviceMemory !== null && profile.deviceMemory <= LOW_MEMORY_GIB;
  const fewCores = profile.hardwareConcurrency !== null && profile.hardwareConcurrency < FEW_CORES;
  return lowMemory || fewCores;
}

/** Экономия трафика или медленная сеть: веса качать нельзя (только T0). */
export function isDataSaver(profile: DeviceProfile): boolean {
  if (profile.saveData === true) return true;
  return profile.effectiveType !== null && SLOW_NETWORKS.has(profile.effectiveType);
}

/** Режим политики: полный набор / только лёгкие / только правила. */
export type PolicyMode = 'full' | 'light-only' | 'rules-only';

export interface PackPolicy {
  readonly mode: PolicyMode;
  /** Категории, которые можно предлагать; пусто — только правила T0. */
  readonly offered: readonly PackCategory[];
  /** Информативное объяснение ограничения; `null` — ограничений нет. */
  readonly note: string | null;
}

const RULES_ONLY_NOTE =
  'Включён режим экономии трафика: подсказки считаются на устройстве лёгкими правилами, ' +
  'модели не загружаются.';
const LIGHT_ONLY_NOTE =
  'Устройство ограничено по памяти или ядрам: доступны лёгкие подсказки, тяжёлые модели ' +
  'скрыты, чтобы не замедлять работу.';

function categoriesOfWeight(weight: PackWeight | 'all'): PackCategory[] {
  return ALL_CATEGORIES.filter(
    (category) => weight === 'all' || PACK_KINDS[category].weight === weight,
  );
}

/**
 * Какие паки предлагать на этом устройстве.
 *
 * Приоритет: экономия трафика (rules-only) важнее слабого железа. Слабое
 * железо оставляет только лёгкие паки; сильное — полный набор.
 */
export function decidePackPolicy(profile: DeviceProfile): PackPolicy {
  if (isDataSaver(profile)) {
    return { mode: 'rules-only', offered: [], note: RULES_ONLY_NOTE };
  }
  if (isWeakDevice(profile)) {
    return { mode: 'light-only', offered: categoriesOfWeight('light'), note: LIGHT_ONLY_NOTE };
  }
  return { mode: 'full', offered: categoriesOfWeight('all'), note: null };
}

/** Оценка места из `navigator.storage.estimate()` (null — неизвестно). */
export interface QuotaSample {
  readonly usage: number | null;
  readonly quota: number | null;
}

export interface PackQuotaGate {
  readonly allowed: boolean;
  /** Требуется свободного места: 2 × размер пака (запас на безопасную запись). */
  readonly requiredBytes: number;
  /** Объяснение отказа; `null` — загрузка разрешена. */
  readonly message: string | null;
}

/**
 * Квотный гейт: загрузка пака разрешена, если свободно ≥ 2× его размера.
 *
 * «Свободно» = `quota − usage`. Если хотя бы одна величина неизвестна,
 * нехватку доказать нельзя — не блокируем (честное «неизвестно»).
 */
export function packQuotaGate(packSizeBytes: number, estimate: QuotaSample): PackQuotaGate {
  const requiredBytes = packSizeBytes * 2;
  if (estimate.usage === null || estimate.quota === null) {
    return { allowed: true, requiredBytes, message: null };
  }
  const available = Math.max(0, estimate.quota - estimate.usage);
  if (available >= requiredBytes) {
    return { allowed: true, requiredBytes, message: null };
  }
  const message =
    `Для тяжёлой модели нужно около ${formatBytes(packSizeBytes)} и ещё столько же ` +
    `свободного места. Сейчас свободно ${formatBytes(available)}. ` +
    'Дневник продолжит работать с лёгкими подсказками.';
  return { allowed: false, requiredBytes, message };
}
