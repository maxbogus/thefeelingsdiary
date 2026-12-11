import type { ReactElement } from 'react';
import type { MlConsent } from '@/ml/consent';

/**
 * Панель «Анализ на устройстве» (TFD-2.3).
 *
 * Показывает размер пака и состояние согласия; сама ничего не грузит —
 * лишь сообщает намерение наверх (`onAllow/onRefuse/onDisable`). Веса
 * начинают грузиться только по `granted` (TFD-2.4). Бейдж «локально» —
 * напоминание, что данные не уходят.
 */
export interface MlPanelProps {
  /** `null` — ещё не спрашивали. */
  readonly consent: MlConsent | null;
  readonly sizeLabel: string;
  /** Размер одноразовой загрузки ORT-рантайма; `undefined` — не показывать. */
  readonly runtimeLabel?: string;
  readonly onAllow: () => void;
  readonly onRefuse: () => void;
  readonly onDisable: () => void;
}

export function MlPanel({
  consent,
  sizeLabel,
  runtimeLabel,
  onAllow,
  onRefuse,
  onDisable,
}: MlPanelProps): ReactElement {
  const on = consent === 'granted';
  return (
    <section className="ml-panel" aria-label="Анализ на устройстве">
      <p className="ml-panel__title">
        Анализ на устройстве <span className="ml-panel__badge">локально</span>
      </p>

      {consent === null ? (
        <>
          <p className="ml-panel__text">
            Модель настроения (~{sizeLabel}) считается в браузере и никуда не отправляется.
            Загрузить её?
          </p>
          {runtimeLabel === undefined ? null : (
            <p className="ml-panel__text">
              Рантайм WebAssembly (~{runtimeLabel}) скачается один раз.
            </p>
          )}
          <div className="ml-panel__actions">
            <button type="button" className="button" onClick={onAllow}>
              Разрешить
            </button>
            <button type="button" className="link" onClick={onRefuse}>
              Не сейчас
            </button>
          </div>
        </>
      ) : on ? (
        <>
          <p className="ml-panel__text">Включено · ~{sizeLabel}. Записи не покидают устройство.</p>
          <div className="ml-panel__actions">
            <button type="button" className="link" onClick={onDisable}>
              Отключить
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="ml-panel__text">Выключено. Модель не загружается.</p>
          <div className="ml-panel__actions">
            <button type="button" className="link" onClick={onAllow}>
              Включить
            </button>
          </div>
        </>
      )}
    </section>
  );
}
