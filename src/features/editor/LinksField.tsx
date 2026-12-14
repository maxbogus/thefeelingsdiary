import { useState, type ReactElement } from 'react';
import { normalizeUrl } from '@/features/editor/link-url';

/**
 * Поле ссылок записи (diploma-2020:R1). Ссылки — только URL, без бинарных
 * вложений: не тянут за собой схему Entry, квоту и экспорт файлов.
 *
 * Ввод принимает адрес с https:// или без — схему добавляем сами. Невалидный
 * URL не сохраняется (подсказка об ошибке), валидный — становится чипом-ссылкой.
 */
export interface LinksFieldProps {
  readonly value: readonly string[];
  readonly onChange: (links: string[]) => void;
}

export function LinksField({ value, onChange }: LinksFieldProps): ReactElement {
  const [draft, setDraft] = useState('');
  const invalid = draft.trim() !== '' && normalizeUrl(draft) === null;

  const commit = (): void => {
    const url = normalizeUrl(draft);
    if (url === null) {
      setDraft('');
      return;
    }
    if (!value.includes(url)) onChange([...value, url]);
    setDraft('');
  };

  const remove = (url: string): void => {
    onChange(value.filter((item) => item !== url));
  };

  return (
    <div className="links-field">
      <span className="tag-field__label">Ссылки</span>
      {value.length > 0 ? (
        <ul className="links-field__list">
          {value.map((url) => (
            <li key={url} className="links-field__item">
              <a href={url} target="_blank" rel="noopener noreferrer">
                {url}
              </a>
              <button
                type="button"
                className="tag-field__remove"
                aria-label={`Убрать ссылку ${url}`}
                onClick={() => {
                  remove(url);
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <input
        className="tag-field__input"
        value={draft}
        placeholder="https://…"
        aria-label="Добавить ссылку"
        aria-invalid={invalid}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          }
        }}
      />
      {invalid ? <span className="links-field__error">Введите корректный адрес</span> : null}
    </div>
  );
}
