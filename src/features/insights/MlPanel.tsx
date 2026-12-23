import type { ReactElement } from 'react';
import type { MlConsent } from '@/ml/consent';
import { t } from '@/i18n';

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
    <section className="ml-panel" aria-label={t('ml.panel.aria')}>
      <p className="ml-panel__title">
        {t('ml.panel.title')} <span className="ml-panel__badge">{t('ml.panel.localBadge')}</span>
      </p>

      {consent === null ? (
        <>
          <p className="ml-panel__text">{t('ml.panel.allowText', { size: sizeLabel })}</p>
          {runtimeLabel === undefined ? null : (
            <p className="ml-panel__text">{t('ml.panel.runtimeText', { size: runtimeLabel })}</p>
          )}
          <div className="ml-panel__actions">
            <button type="button" className="button" onClick={onAllow}>
              {t('ml.panel.allow')}
            </button>
            <button type="button" className="link" onClick={onRefuse}>
              {t('ml.panel.notNow')}
            </button>
          </div>
        </>
      ) : on ? (
        <>
          <p className="ml-panel__text">{t('ml.panel.enabled', { size: sizeLabel })}</p>
          <div className="ml-panel__actions">
            <button type="button" className="link" onClick={onDisable}>
              {t('ml.panel.disable')}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="ml-panel__text">{t('ml.panel.disabled')}</p>
          <div className="ml-panel__actions">
            <button type="button" className="link" onClick={onAllow}>
              {t('ml.panel.enable')}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
