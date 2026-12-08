import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { filterEntries, type EntryFilter } from '@/entities/entry/filter';
import type { Entry } from '@/entities/entry/schema';
import { buildFeed, PAGE_SIZE, type Feed } from '@/features/list/feed';

/**
 * Окно бесконечной ленты (TFD-1.32).
 *
 * Данные лежат в памяти целиком (ADR-002: 2 000 записей дешевле курсоров),
 * поэтому «пагинация» — это лимит отрисовки, а не запрос к IndexedDB.
 * Подгрузка идёт двумя путями: IntersectionObserver у сентинела и
 * обычная кнопка «Показать ещё» — она же фолбэк для окружений без наблюдателя
 * (старые браузеры, jsdom, клавиатурная навигация).
 */

export interface InfiniteFeed {
  readonly feed: Feed;
  readonly hasMore: boolean;
  readonly loadMore: () => void;
  /** Callback-ref сентинела. Принимает null при размонтировании кнопки. */
  readonly sentinelRef: (element: HTMLButtonElement | null) => void;
  /** Расширяет окно до записи: выбранная строка и undo не должны «пропадать». */
  readonly revealEntry: (id: string) => void;
}

export function useInfiniteFeed(
  entries: readonly Entry[],
  filter: EntryFilter,
  scrollRoot: HTMLElement | null = null,
): InfiniteFeed {
  const filtered = useMemo(() => filterEntries(entries, filter), [entries, filter]);
  const [limit, setLimit] = useState(PAGE_SIZE);

  const filteredRef = useRef(filtered);
  useEffect(() => {
    filteredRef.current = filtered;
  }, [filtered]);

  // Сброс окна — только при смене фильтра. Автосейв меняет идентичность
  // `entries` на каждом сохранении: если сбрасывать и по нему, список будет
  // «схлопываться» в первые 50 строк, пока пользователь печатает. Запрос входит
  // в ключ, чтобы новое окно считалось от начала нового результата (TFD-1.7).
  const filterKey = `${filter.period}:${filter.moods.join(',')}:${filter.query ?? ''}`;
  useEffect(() => {
    setLimit(PAGE_SIZE);
  }, [filterKey]);

  const loadMore = useCallback(() => {
    setLimit((current) => current + PAGE_SIZE);
  }, []);

  const loadMoreRef = useRef(loadMore);
  useEffect(() => {
    loadMoreRef.current = loadMore;
  }, [loadMore]);

  const observerRef = useRef<IntersectionObserver | null>(null);

  const sentinelRef = useCallback(
    (element: HTMLButtonElement | null) => {
      observerRef.current?.disconnect();
      observerRef.current = null;
      if (element === null || typeof IntersectionObserver === 'undefined') return;

      const observer = new IntersectionObserver(
        (records) => {
          if (records.some((record) => record.isIntersecting)) loadMoreRef.current();
        },
        { root: scrollRoot, rootMargin: '600px 0px' },
      );
      observer.observe(element);
      observerRef.current = observer;
    },
    [scrollRoot],
  );

  useEffect(
    () => () => {
      observerRef.current?.disconnect();
    },
    [],
  );

  const revealEntry = useCallback((id: string) => {
    const index = filteredRef.current.findIndex((entry) => entry.id === id);
    if (index === -1) return;
    setLimit((current) => Math.max(current, index + 1));
  }, []);

  const feed = useMemo(() => buildFeed(filtered, limit), [filtered, limit]);

  return { feed, hasMore: feed.shown < feed.total, loadMore, sentinelRef, revealEntry };
}
