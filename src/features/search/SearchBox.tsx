import type { ReactElement } from 'react';
import { t } from '@/i18n';

/**
 * Поле поиска по записям (TFD-1.7).
 *
 * Поиск идёт по заголовку и телу; регистр и «ё/е» не важны (см.
 * `entities/entry/search`). Контролируемый инпут: изменение применяется на
 * каждый ввод через конвейер фильтра, а окно ленты сбрасывается по смене
 * фильтра (TFD-1.32). Счётчик результатов и «Ничего не найдено» — теми же
 * словами, что и у фильтров, чтобы состояния не расходились.
 */

export interface SearchBoxProps {
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** Сколько записей прошло поиск (и остальные фильтры). */
  readonly resultCount: number;
}

export function SearchBox({ value, onChange, resultCount }: SearchBoxProps): ReactElement {
  const active = value.trim() !== '';

  return (
    <div className="search" role="search">
      <input
        type="search"
        className="search__input"
        aria-label={t('search.label')}
        placeholder={t('search.placeholder')}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />

      {active ? (
        <button
          type="button"
          className="link search__clear"
          onClick={() => {
            onChange('');
          }}
        >
          {t('search.clear')}
        </button>
      ) : null}

      {active ? (
        <p className="search__count" role="status">
          {t('search.found', { count: resultCount })}
        </p>
      ) : null}
    </div>
  );
}
