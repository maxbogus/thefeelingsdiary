/**
 * Управляемый IntersectionObserver для jsdom (TFD-1.32).
 *
 * jsdom не реализует IntersectionObserver вовсе (`typeof === 'undefined'`),
 * поэтому подменяем его реализацией, которую тест может «пересечь» вручную:
 * `triggerIntersection()`. Это позволяет проверять инфинити-скролл без таймеров
 * и без реального скролла.
 */

type EntryList = IntersectionObserverEntry[];
type ObserverCallback = (entries: EntryList, observer: IntersectionObserver) => void;

class MockIntersectionObserver implements IntersectionObserver {
  readonly root: Element | Document | null;
  readonly rootMargin: string;
  readonly thresholds: readonly number[] = [0];

  private readonly callback: ObserverCallback;

  constructor(callback: ObserverCallback, options?: IntersectionObserverInit) {
    this.callback = callback;
    this.root = options?.root ?? null;
    this.rootMargin = options?.rootMargin ?? '0px';
    observers.add(this);
  }

  observe(): void {
    /* наблюдение эмулирует triggerIntersection() */
  }

  unobserve(): void {
    /* в моке нечего снимать: наблюдатели снимаются disconnect() */
  }

  disconnect(): void {
    observers.delete(this);
  }

  takeRecords(): EntryList {
    return [];
  }

  /** Тестовый триггер: сообщает «сентинел в зоне видимости». */
  notify(): void {
    this.callback([{ isIntersecting: true } as IntersectionObserverEntry], this);
  }
}

const observers = new Set<MockIntersectionObserver>();

/** Ставит мок в глобальное окружение (вызывается из `src/test/setup.ts`). */
export function installIntersectionObserver(): void {
  Object.defineProperty(globalThis, 'IntersectionObserver', {
    value: MockIntersectionObserver,
    configurable: true,
    writable: true,
  });
}

/** Убирает мок: так тестируется фолбэк-кнопка «Показать ещё» без наблюдателя. */
export function uninstallIntersectionObserver(): void {
  Reflect.deleteProperty(globalThis, 'IntersectionObserver');
}

/** Все живые наблюдатели «увидели» сентинел. */
export function triggerIntersection(): void {
  for (const observer of [...observers]) observer.notify();
}

/** Между тестами: наблюдатели одного теста не должны влиять на следующий. */
export function resetIntersectionObservers(): void {
  observers.clear();
}
