import type { ReactElement } from 'react';
import { t } from '@/i18n';
import type { Theme } from '@/features/theme/theme';

/** Опции выбора темы: значение, ключ подписи и ключ подсказки-статуса. */
const THEME_OPTIONS: readonly {
  value: Theme;
  labelKey: 'theme.light' | 'theme.dark' | 'theme.system';
  hintKey: 'theme.hint.light' | 'theme.hint.dark' | 'theme.hint.system';
}[] = [
  { value: 'light', labelKey: 'theme.light', hintKey: 'theme.hint.light' },
  { value: 'dark', labelKey: 'theme.dark', hintKey: 'theme.hint.dark' },
  { value: 'system', labelKey: 'theme.system', hintKey: 'theme.hint.system' },
];

export interface ThemePickerProps {
  readonly theme: Theme;
  readonly onChange: (theme: Theme) => void;
}

/**
 * Выбор темы оформления — сегментированный контрол из трёх опций
 * (diploma-2020:R50,R52,R53).
 *
 * Семантика — нативные radio-инпуты в общей группе: клавиатура и скринридеры
 * работают без самописного roving-tabindex, а превью-свотч показывает разницу
 * тем (светлая/тёмная/системная) ещё до переключения.
 */
export function ThemePicker({ theme, onChange }: ThemePickerProps): ReactElement {
  const hintKey = THEME_OPTIONS.find((option) => option.value === theme)?.hintKey;
  const hint = hintKey === undefined ? '' : t(hintKey);

  return (
    <section className="ml-panel" aria-label={t('theme.title')}>
      <p className="ml-panel__title">{t('theme.title')}</p>
      <div className="theme-picker__options" role="radiogroup" aria-label={t('theme.group')}>
        {THEME_OPTIONS.map((option) => (
          <label
            key={option.value}
            className="theme-picker__option"
            data-active={option.value === theme}
          >
            <input
              type="radio"
              name="theme"
              value={option.value}
              checked={option.value === theme}
              onChange={() => {
                onChange(option.value);
              }}
              className="theme-picker__input"
            />
            <span
              className={`theme-picker__swatch theme-picker__swatch--${option.value}`}
              aria-hidden="true"
            />
            <span className="theme-picker__label">{t(option.labelKey)}</span>
          </label>
        ))}
      </div>
      <p className="ml-panel__text" role="status">
        {hint}
      </p>
    </section>
  );
}
