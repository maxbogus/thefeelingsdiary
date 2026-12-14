import { useState, type ReactElement } from 'react';

/**
 * Поле свободных тегов (люди/ситуации/цели) — ввод через запятую превращается
 * в чипы. Коммит по Enter или blur; повторный тег не дублируется.
 *
 * Общий компонент для `people`, `situations` и `goals` (diploma-2020:R11-12,
 * R34-35): хранится как массив строк в записи, отдельного справочника нет.
 */
export interface TagFieldProps {
  readonly label: string;
  readonly value: readonly string[];
  readonly onChange: (tags: string[]) => void;
  readonly placeholder?: string;
}

export function TagField({ label, value, onChange, placeholder }: TagFieldProps): ReactElement {
  const [draft, setDraft] = useState('');

  const commit = (): void => {
    const added = draft
      .split(',')
      .map((tag) => tag.trim())
      .filter((tag) => tag !== '');
    if (added.length === 0) {
      setDraft('');
      return;
    }
    const next = [...value];
    for (const tag of added) if (!next.includes(tag)) next.push(tag);
    onChange(next);
    setDraft('');
  };

  const remove = (tag: string): void => {
    onChange(value.filter((item) => item !== tag));
  };

  return (
    <div className="tag-field">
      <span className="tag-field__label">{label}</span>
      {value.length > 0 ? (
        <div className="tag-field__chips">
          {value.map((tag) => (
            <span key={tag} className="tag-field__chip">
              {tag}
              <button
                type="button"
                className="tag-field__remove"
                aria-label={`Убрать ${tag}`}
                onClick={() => {
                  remove(tag);
                }}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}
      <input
        className="tag-field__input"
        value={draft}
        placeholder={placeholder ?? `${label}, через запятую`}
        aria-label={label}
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
    </div>
  );
}
