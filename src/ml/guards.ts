import type { InferenceGuards } from '@/ml/analysis';

/**
 * Считывает guards инференса из окружения (TFD-2.4, ADR-002 «Триггер инференса»).
 *
 * Всё, что недоступно (нет `connection`, нет `getBattery`), трактуется как
 * «не мешает»: T0-подсказка должна работать и в тестах, и в старых браузерах.
 */
interface NavigatorWithConnection extends Navigator {
  readonly connection?: { readonly saveData?: boolean };
}

interface BatteryLike {
  readonly charging: boolean;
  readonly level: number;
}

interface NavigatorWithBattery extends Navigator {
  getBattery?: () => Promise<BatteryLike>;
}

/** Порог батареи, ниже которого тяжёлые веса не грузим (ADR-002). */
const BATTERY_FLOOR = 0.2;

export async function readInferenceGuards(): Promise<InferenceGuards> {
  const tabVisible = typeof document === 'undefined' || document.visibilityState === 'visible';

  const connection = (navigator as NavigatorWithConnection).connection;
  const saveData = connection?.saveData === true;

  let batteryLow = false;
  try {
    const getBattery = (navigator as NavigatorWithBattery).getBattery;
    if (typeof getBattery === 'function') {
      const battery = await getBattery.call(navigator);
      batteryLow = !battery.charging && battery.level < BATTERY_FLOOR;
    }
  } catch {
    // API недоступен или запрещён — батарею не считаем блокером.
  }

  return { tabVisible, saveData, batteryLow };
}
