import { useState, type KeyboardEvent, type ReactElement } from 'react';
import { suggestTags } from '@/entities/tag/autocomplete';
import type { GhostTag } from '@/entities/tag/ghost';
import { tagFromInput, type Tag } from '@/entities/tag/schema';
import { t } from '@/i18n';

/**
 * Единое поле тегов записи (ADR-008, Фаза 1).
 *
 * Одна строка чипсов + ghost-инпут: dashed-разделитель сверху, 13px, серый.
 * Ввод по запятой / Enter / blur; каждый токен нормализуется (`tagFromInput` →
 * `normalizeTag`), префикс `#`/`>` задаёт kind и стрипается из display.
 * Связь хранится массивом ключей (`Entry.tags`); display берётся из словаря
 * `tags` (fallback — сам ключ).
 */
export interface TagsFieldProps {
  /** Ключи тегов записи (нормализованные). */
  readonly value: readonly string[];
  /** Словарь тегов для display по ключу. */
  readonly tags: readonly Tag[];
  /** Новый список ключей после добавления/удаления. */
  readonly onChange: (keys: string[]) => void;
  /** Убедиться, что тег есть в словаре (вызывается при добавлении). */
  readonly onEnsureTag?: (tag: Tag) => void;
  /** Кандидаты-призраки (Фаза 4): dashed-чипсы, НЕ добавляются сами. */
  readonly ghosts?: readonly GhostTag[];
  /** Подтвердить призрака кликом → коммит в запись. */
  readonly onConfirmGhost?: (ghost: GhostTag) => void;
  /** Отклонить призрака (×) → не предлагать в сессии. */
  readonly onRejectGhost?: (ghost: GhostTag) => void;
  /** Резолвер ключа через алиасы слияния (Фаза 5), по умолчанию — как есть. */
  readonly resolveKey?: (key: string) => string;
  /** Первый фокус на поле (Фаза 6): прогрев модели, не на загрузке страницы. */
  readonly onFirstFocus?: () => void;
}

export function TagsField({
  value,
  tags,
  onChange,
  onEnsureTag,
  ghosts = [],
  onConfirmGhost,
  onRejectGhost,
  resolveKey,
  onFirstFocus,
}: TagsFieldProps): ReactElement {
  const [draft, setDraft] = useState('');
  // display только что добавленных тегов — чтобы чип не мигал ключом, пока
  // словарь не перечитан (и чтобы юнит-тест был детерминированным).
  const [local, setLocal] = useState<readonly Tag[]>([]);
  // Автокомплит из истории (Фаза 2): подсказки + активная строка.
  const [dismissed, setDismissed] = useState(false);
  const [highlight, setHighlight] = useState(0);
  // Прогрев модели по первому фокусу (Фаза 6) — зовём один раз.
  const [focusedOnce, setFocusedOnce] = useState(false);

  const displayByKey = new Map<string, string>();
  for (const tag of tags) displayByKey.set(tag.key, tag.display);
  for (const tag of local) if (!displayByKey.has(tag.key)) displayByKey.set(tag.key, tag.display);

  const suggestions = dismissed || draft.trim() === '' ? [] : suggestTags(draft, tags);
  const activeIndex = suggestions.length === 0 ? -1 : Math.min(highlight, suggestions.length - 1);

  const commit = (): void => {
    const next = [...value];
    const ensured: Tag[] = [];
    for (const token of draft.split(',')) {
      const tag = tagFromInput(token, Date.now());
      if (tag === null) continue;
      const key = resolveKey === undefined ? tag.key : resolveKey(tag.key);
      if (next.includes(key)) continue;
      const chosen = key === tag.key ? tag : { ...tag, key };
      next.push(key);
      ensured.push(chosen);
    }
    setDraft('');
    setDismissed(false);
    setHighlight(0);
    if (ensured.length === 0) return;
    setLocal((current) => [...current, ...ensured]);
    for (const tag of ensured) onEnsureTag?.(tag);
    onChange(next);
  };

  // Выбор подсказки (клик или Enter по активной строке).
  const selectTag = (tag: Tag): void => {
    setDraft('');
    setDismissed(false);
    setHighlight(0);
    const key = resolveKey === undefined ? tag.key : resolveKey(tag.key);
    if (value.includes(key)) return;
    const chosen = key === tag.key ? tag : { ...tag, key };
    setLocal((current) => [...current, chosen]);
    onEnsureTag?.(chosen);
    onChange([...value, key]);
  };

  const remove = (key: string): void => {
    onChange(value.filter((item) => item !== key));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown' && suggestions.length > 0) {
      event.preventDefault();
      setHighlight((current) => {
        const base = Math.min(current, suggestions.length - 1);
        return (base + 1) % suggestions.length;
      });
      return;
    }
    if (event.key === 'ArrowUp' && suggestions.length > 0) {
      event.preventDefault();
      setHighlight((current) => {
        const base = Math.min(current, suggestions.length - 1);
        return (base - 1 + suggestions.length) % suggestions.length;
      });
      return;
    }
    if (event.key === 'Escape' && suggestions.length > 0) {
      event.preventDefault();
      setDismissed(true);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const suggestion = suggestions[activeIndex];
      if (suggestion !== undefined) {
        selectTag(suggestion);
        return;
      }
      commit();
      return;
    }
    if (event.key === ',') {
      event.preventDefault();
      commit();
      return;
    }
    if (event.key === 'Backspace' && draft === '' && value.length > 0) {
      const last = value[value.length - 1];
      if (last !== undefined) remove(last);
    }
  };

  return (
    <div className="tags-field">
      {value.map((key) => {
        const display = displayByKey.get(key) ?? key;
        return (
          <span key={key} className="tags-field__chip">
            {display}
            <button
              type="button"
              className="tags-field__remove"
              aria-label={t('tags.remove', { tag: display })}
              onClick={() => {
                remove(key);
              }}
            >
              ×
            </button>
          </span>
        );
      })}
      {ghosts.map((ghost) => (
        <span key={`ghost-${ghost.key}`} className="tags-field__ghost">
          <button
            type="button"
            className="tags-field__ghost-add"
            aria-label={t('tags.addGhost', { tag: ghost.display })}
            onMouseDown={(event) => {
              event.preventDefault();
            }}
            onClick={() => {
              onConfirmGhost?.(ghost);
            }}
          >
            {ghost.display}
            <span className="tags-field__ghost-mark">
              {ghost.isNew ? t('tags.ghostNew') : t('tags.ghostCanon')}
            </span>
          </button>
          <button
            type="button"
            className="tags-field__ghost-reject"
            aria-label={t('tags.hideGhost', { tag: ghost.display })}
            onMouseDown={(event) => {
              event.preventDefault();
            }}
            onClick={() => {
              onRejectGhost?.(ghost);
            }}
          >
            ×
          </button>
        </span>
      ))}
      <div className="tags-field__combo">
        <input
          className="tags-field__input"
          value={draft}
          placeholder={t('tags.placeholder')}
          aria-label={t('tags.aria')}
          aria-expanded={suggestions.length > 0}
          aria-autocomplete="list"
          onFocus={() => {
            if (!focusedOnce) {
              setFocusedOnce(true);
              onFirstFocus?.();
            }
          }}
          onChange={(event) => {
            setDraft(event.target.value);
            setDismissed(false);
            setHighlight(0);
          }}
          onBlur={commit}
          onKeyDown={onKeyDown}
        />
        {suggestions.length > 0 ? (
          <ul
            className="tags-field__suggestions"
            role="listbox"
            aria-label={t('tags.suggestionsAria')}
          >
            {suggestions.map((tag, index) => (
              <li key={tag.key} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={index === activeIndex}
                  className={
                    index === activeIndex
                      ? 'tags-field__suggestion tags-field__suggestion--active'
                      : 'tags-field__suggestion'
                  }
                  onMouseDown={(event) => {
                    event.preventDefault();
                  }}
                  onClick={() => {
                    selectTag(tag);
                  }}
                >
                  {tag.display}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
