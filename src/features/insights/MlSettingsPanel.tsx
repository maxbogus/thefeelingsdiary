import type { ReactElement } from 'react';
import type { MlSettings } from '@/ml/settings';
import type { MlState } from '@/ml/state';

/**
 * Экран настроек ML (TFD-3.4).
 *
 * Сводит в одно место то, чего не было в других панелях: порог чувствительности
 * θ_hi/θ_lo оценки T0, режим «не предлагать», сброс кэша анализа и показ
 * текущей ступени лестницы с причиной спуска (раньше — только в dev `DevPanel`).
 * Вкл/выкл паков НЕ дублируется — это согласие (`MlPanel`, TFD-2.3).
 *
 * Компонент управляемый: сообщает новое состояние наверх (`onChange`), сам
 * ничего не пишет в хранилище.
 */
export interface MlSettingsPanelProps {
  readonly settings: MlSettings;
  readonly mlState: MlState | null;
  readonly onChange: (next: MlSettings) => void;
  readonly onResetCache: () => void;
}

export function MlSettingsPanel({
  settings,
  mlState,
  onChange,
  onResetCache,
}: MlSettingsPanelProps): ReactElement {
  const { thresholds, noSuggest } = settings;

  const setThreshold = (patch: Partial<{ hi: number; lo: number }>): void => {
    onChange({ ...settings, thresholds: { ...thresholds, ...patch } });
  };

  const tier = mlState === null ? '—' : mlState.tier;
  const reason = mlState?.downgraded == null ? '' : ` · причина: ${mlState.downgraded}`;

  return (
    <section className="ml-panel" aria-label="Настройки анализа">
      <p className="ml-panel__title">Настройки анализа</p>

      <div className="ml-settings__row">
        <label className="ml-settings__label" htmlFor="ml-threshold-hi">
          Верхний порог θ: «хорошо» от {thresholds.hi.toFixed(2)}
        </label>
        <input
          id="ml-threshold-hi"
          className="ml-settings__range"
          type="range"
          min={0.05}
          max={0.9}
          step={0.01}
          value={thresholds.hi}
          onChange={(event) => {
            setThreshold({ hi: Number(event.target.value) });
          }}
        />
      </div>

      <div className="ml-settings__row">
        <label className="ml-settings__label" htmlFor="ml-threshold-lo">
          Нижний порог θ: «плохо» от {thresholds.lo.toFixed(2)}
        </label>
        <input
          id="ml-threshold-lo"
          className="ml-settings__range"
          type="range"
          min={-0.9}
          max={-0.05}
          step={0.01}
          value={thresholds.lo}
          onChange={(event) => {
            setThreshold({ lo: Number(event.target.value) });
          }}
        />
      </div>

      <label className="ml-settings__check">
        <input
          type="checkbox"
          checked={noSuggest}
          onChange={(event) => {
            onChange({ ...settings, noSuggest: event.target.checked });
          }}
        />
        Не предлагать настроение автоматически
      </label>

      <div className="ml-panel__actions">
        <button type="button" className="link" onClick={onResetCache}>
          Сбросить кэш анализа
        </button>
      </div>

      <p className="ml-panel__text">
        Ступень: {tier}
        {reason}
      </p>
    </section>
  );
}
