import { Fragment, useEffect, type MouseEvent, type ReactElement } from 'react';
import { EMPTY_FILTER, type EntryFilter } from '@/entities/entry/filter';
import type { Entry } from '@/entities/entry/schema';
import { highlightSegments, normalizeQuery } from '@/entities/entry/search';
import type { Tag } from '@/entities/tag/schema';
import { DigestPanel } from '@/features/insights/DigestPanel';
import { formatDate, preview } from '@/features/list/entry-format';
import { PAGE_SIZE } from '@/features/list/feed';
import { ListFilters } from '@/features/list/ListFilters';
import { useInfiniteFeed } from '@/features/list/useInfiniteFeed';
import { moodLabel } from '@/features/mood/moods';
import { SearchBox } from '@/features/search/SearchBox';
import { t } from '@/i18n';

/**
 * Список записей: месяцы → дни → карточки, с фильтрами и бесконечной лентой
 * (TFD-1.6, TFD-1.23, TFD-1.30…1.32).
 *
 * Данные приходят целиком (ADR-002), поэтому «бесконечность» — это окно
 * отрисовки: первая порция `PAGE_SIZE`, дальше IntersectionObserver у кнопки
 * «Показать ещё». Прежний лимит на месяц оставлял записи №31+ недостижимыми.
 */

export interface EntryListProps {
  readonly entries: readonly Entry[];
  readonly selectedId: string | null;
  readonly filter: EntryFilter;
  readonly onFilterChange: (filter: EntryFilter) => void;
  /** Словарь тегов для чипов фильтра (ADR-008). */
  readonly tags?: readonly Tag[];
  /** Открыть экран создания (мобильный вход в пикер настроения, TFD-1.40). */
  readonly onCreate: () => void;
  readonly onSelect: (id: string) => void;
  readonly onDelete: (id: string) => void;
  /** Скроллер ленты: окно `.list__scroll` (свой вертикальный скролл). */
  readonly scrollRoot?: HTMLElement | null;
  /** Отдаёт `.list__scroll` наружу: он же scrollRoot для позиции и инфинити-скролла. */
  readonly listRef?: (element: HTMLElement | null) => void;
}

function titleOf(entry: Entry): string {
  return entry.title === '' ? t('list.untitled') : t('list.titleQuoted', { title: entry.title });
}

function moodOf(entry: Entry): string {
  return entry.mood === null ? t('list.moodNotSet') : moodLabel(entry.mood);
}

interface EntryRowProps {
  readonly entry: Entry;
  readonly selected: boolean;
  /** Нормализованный запрос поиска; пустой — без подсветки (TFD-1.7). */
  readonly query: string;
  readonly onSelect: (id: string) => void;
  readonly onDelete: (id: string) => void;
}

/**
 * Подсветка найденного (TFD-1.7).
 *
 * `query` уже нормализован (`normalizeQuery`), а сегменты режутся из исходного
 * текста — поэтому регистр и «ё/е» в карточке остаются как у автора.
 */
function Highlighted({
  text,
  query,
}: {
  readonly text: string;
  readonly query: string;
}): ReactElement {
  if (query === '') return <>{text}</>;

  return (
    <>
      {highlightSegments(text, query).map((segment, index) =>
        segment.match ? (
          <mark key={index} className="search__hit" data-testid="search-hit">
            {segment.text}
          </mark>
        ) : (
          <Fragment key={index}>{segment.text}</Fragment>
        ),
      )}
    </>
  );
}

/** Одна карточка: кликабельна целиком, удаление — отдельная зона (TFD-1.21). */
function EntryRow({ entry, selected, query, onSelect, onDelete }: EntryRowProps): ReactElement {
  return (
    <li className={`entry${selected ? ' entry--active' : ''}`} data-testid="entry">
      {/*
       * Вся карточка — одна кнопка: дата тоже внутри, поэтому целиться в строку
       * проще, чем в узкий прямоугольник текста.
       */}
      <button
        type="button"
        className="entry__open"
        aria-label={t('list.openEntryAria', { title: titleOf(entry), mood: moodOf(entry) })}
        onClick={() => {
          onSelect(entry.id);
        }}
      >
        <span className={`dot dot--${entry.mood ?? 'none'}`} aria-hidden="true" />
        <span className="entry__title" data-testid="entry-title">
          <Highlighted
            text={entry.title === '' ? t('list.untitledTitle') : entry.title}
            query={query}
          />
        </span>
        <span className="entry__text">
          <Highlighted text={preview(entry.text)} query={query} />
        </span>
        <span className="entry__meta">
          <time dateTime={entry.createdAt}>{formatDate(entry.createdAt)}</time>
        </span>
      </button>
      {/* Промах по «Удалить» не должен открывать запись. */}
      <button
        type="button"
        className="entry__delete"
        aria-label={t('list.deleteEntryAria', { title: titleOf(entry) })}
        onClick={(event: MouseEvent<HTMLButtonElement>) => {
          event.stopPropagation();
          onDelete(entry.id);
        }}
      >
        {t('list.delete')}
      </button>
    </li>
  );
}

export function EntryList({
  entries,
  selectedId,
  filter,
  onFilterChange,
  tags = [],
  onCreate,
  onSelect,
  onDelete,
  scrollRoot = null,
  listRef,
}: EntryListProps): ReactElement {
  const { feed, hasMore, loadMore, sentinelRef, revealEntry } = useInfiniteFeed(
    entries,
    filter,
    scrollRoot,
  );

  // Выбранная запись (в том числе восстановленная после undo) не должна
  // оказаться за пределами окна: иначе подсветка ведёт в никуда.
  useEffect(() => {
    if (selectedId !== null) revealEntry(selectedId);
  }, [selectedId, revealEntry]);

  const query = filter.query ?? '';
  const normalizedQuery = normalizeQuery(query);
  const nothingMatched = entries.length > 0 && feed.total === 0;

  return (
    <section className="list" aria-label={t('list.title')}>
      {/* Поиск и фильтры висят над лентой и не скроллятся: сам скролл живёт
          в `.list__scroll`, поэтому шапка списка остаётся на месте. */}
      <div className="list__tools">
        {/* Вход создания для мобильного каркаса: на десктопе (split) пикер
            настроения всегда виден в панели редактора, поэтому кнопка скрыта
            CSS и не дублирует создание (TFD-1.40). */}
        <button type="button" className="button list__add" onClick={onCreate}>
          {t('list.addEntry')}
        </button>

        <SearchBox
          value={query}
          onChange={(value) => {
            onFilterChange({ ...filter, query: value });
          }}
          resultCount={feed.total}
        />

        <ListFilters
          filter={filter}
          onChange={onFilterChange}
          shown={feed.shown}
          total={feed.total}
          tags={tags}
        />

        {/* Дайджест (TFD-2.8) висит в шапке списка и не скроллится: числа
            считаются по всем записям, независимо от фильтра и поиска. */}
        <DigestPanel entries={entries} />
      </div>

      <div className="list__scroll" ref={listRef}>
        {entries.length === 0 ? (
          <p className="empty">{t('list.empty')}</p>
        ) : nothingMatched ? (
          <p className="empty">
            {normalizedQuery !== ''
              ? t('list.noMatchQuery', { query: query.trim() })
              : t('list.noMatchFilter')}{' '}
            <button
              type="button"
              className="link"
              onClick={() => {
                onFilterChange(EMPTY_FILTER);
              }}
            >
              {normalizedQuery !== '' ? t('list.resetSearch') : t('list.resetFilter')}
            </button>
          </p>
        ) : (
          <>
            {feed.months.map((month) => (
              <section key={month.key} className="month" data-testid="month">
                <h2 className="month__title" data-testid="month-title">
                  {month.label}
                  <span className="month__count">{month.total}</span>
                </h2>
                {month.days.map((day) => (
                  <div key={day.key} className="day">
                    <h3 className="day__title" data-testid="day-title">
                      {day.label}
                      <span className="day__count">{day.entries.length}</span>
                    </h3>
                    <ul className="month__entries">
                      {day.entries.map((entry) => (
                        <EntryRow
                          key={entry.id}
                          entry={entry}
                          selected={entry.id === selectedId}
                          query={normalizedQuery}
                          onSelect={onSelect}
                          onDelete={onDelete}
                        />
                      ))}
                    </ul>
                  </div>
                ))}
              </section>
            ))}

            {hasMore ? (
              <div className="list__more">
                {/* Сентинел — настоящая кнопка: работает без IntersectionObserver. */}
                <button
                  ref={sentinelRef}
                  type="button"
                  className="button button--ghost"
                  onClick={loadMore}
                >
                  {t('list.loadMore', { count: Math.min(PAGE_SIZE, feed.total - feed.shown) })}
                </button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
