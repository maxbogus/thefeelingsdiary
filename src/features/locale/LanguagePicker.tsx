import type { ReactElement } from 'react';
import { t, type Locale } from '@/i18n';

/** Опции выбора языка: код локали, подпись (родное название) и ключ подсказки. */
const LANGUAGE_OPTIONS: readonly {
  value: Locale;
  labelKey: 'language.ru' | 'language.en';
  hintKey: 'language.hint.ru' | 'language.hint.en';
}[] = [
  { value: 'ru', labelKey: 'language.ru', hintKey: 'language.hint.ru' },
  { value: 'en', labelKey: 'language.en', hintKey: 'language.hint.en' },
];

export interface LanguagePickerProps {
  readonly locale: Locale;
  readonly onChange: (locale: Locale) => void;
}

/**
 * Переключатель языка интерфейса (RU/EN). Нативные radio-инпуты в общей
 * группе — клавиатура и скринридеры работают из коробки.
 */
export function LanguagePicker({ locale, onChange }: LanguagePickerProps): ReactElement {
  const hint = LANGUAGE_OPTIONS.find((option) => option.value === locale)?.hintKey;
  const hintText = hint === undefined ? '' : t(hint);

  return (
    <section className="ml-panel" aria-label={t('language.title')}>
      <p className="ml-panel__title">{t('language.title')}</p>
      <div className="theme-picker__options" role="radiogroup" aria-label={t('language.group')}>
        {LANGUAGE_OPTIONS.map((option) => (
          <label
            key={option.value}
            className="theme-picker__option"
            data-active={option.value === locale}
          >
            <input
              type="radio"
              name="locale"
              value={option.value}
              checked={option.value === locale}
              onChange={() => {
                onChange(option.value);
              }}
              className="theme-picker__input"
            />
            <span className="theme-picker__label">{t(option.labelKey)}</span>
          </label>
        ))}
      </div>
      <p className="ml-panel__text" role="status">
        {hintText}
      </p>
    </section>
  );
}
