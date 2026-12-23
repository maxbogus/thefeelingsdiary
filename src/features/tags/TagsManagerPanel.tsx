import { useState, type ReactElement } from 'react';
import type { Tag } from '@/entities/tag/schema';

/**
 * Панель управления тегами (Фаза 5, ADR-008): редактирование `group` и ручной
 * мерж «X → Y». Живёт в табе «Настройки». Группа — только подпись для порядка,
 * в матчинге не участвует; мерж — явное действие по кнопке (никогда не авто).
 */
export interface TagsManagerPanelProps {
  readonly tags: readonly Tag[];
  readonly onSetGroup: (key: string, group: string | null) => void;
  readonly onMerge: (fromKey: string, toKey: string) => void;
}

function TagRow({
  tag,
  onSetGroup,
}: {
  readonly tag: Tag;
  readonly onSetGroup: (key: string, group: string | null) => void;
}): ReactElement {
  const [group, setGroup] = useState(tag.group ?? '');

  const commit = (): void => {
    const trimmed = group.trim();
    onSetGroup(tag.key, trimmed === '' ? null : trimmed);
  };

  return (
    <li className="tags-manager__row">
      <span className="tags-manager__display">{tag.display}</span>
      <input
        className="tags-manager__group"
        value={group}
        placeholder="группа"
        aria-label={`Группа для ${tag.display}`}
        onChange={(event) => {
          setGroup(event.target.value);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          }
        }}
      />
    </li>
  );
}

export function TagsManagerPanel({
  tags,
  onSetGroup,
  onMerge,
}: TagsManagerPanelProps): ReactElement {
  const [fromKey, setFromKey] = useState('');
  const [toKey, setToKey] = useState('');
  const sorted = [...tags].sort((left, right) => left.display.localeCompare(right.display, 'ru'));
  const canMerge = fromKey !== '' && toKey !== '' && fromKey !== toKey;

  if (tags.length === 0) {
    return (
      <section className="ml-panel tags-manager" aria-label="Теги">
        <p className="ml-panel__title">Теги</p>
        <p className="ml-panel__text">Тегов пока нет — добавьте их в записях.</p>
      </section>
    );
  }

  return (
    <section className="ml-panel tags-manager" aria-label="Теги">
      <p className="ml-panel__title">Теги</p>
      <p className="ml-panel__text">
        Группа — подпись для порядка, на подсказки и поиск не влияет. Объединение переносит записи
        на один тег и запоминает старый ключ как алиас.
      </p>
      <ul className="tags-manager__list">
        {sorted.map((tag) => (
          <TagRow key={tag.key} tag={tag} onSetGroup={onSetGroup} />
        ))}
      </ul>
      <div className="tags-manager__merge">
        <select
          className="tags-manager__select"
          aria-label="Объединить тег"
          value={fromKey}
          onChange={(event) => {
            setFromKey(event.target.value);
          }}
        >
          <option value="">—</option>
          {sorted.map((tag) => (
            <option key={tag.key} value={tag.key}>
              {tag.display}
            </option>
          ))}
        </select>
        <span aria-hidden="true">→</span>
        <select
          className="tags-manager__select"
          aria-label="В тег"
          value={toKey}
          onChange={(event) => {
            setToKey(event.target.value);
          }}
        >
          <option value="">—</option>
          {sorted.map((tag) => (
            <option key={tag.key} value={tag.key}>
              {tag.display}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="link"
          disabled={!canMerge}
          onClick={() => {
            onMerge(fromKey, toKey);
            setFromKey('');
            setToKey('');
          }}
        >
          Объединить
        </button>
      </div>
    </section>
  );
}
