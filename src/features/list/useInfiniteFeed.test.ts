import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EMPTY_FILTER, type EntryFilter } from '@/entities/entry/filter';
import { emptyDoc, type Entry } from '@/entities/entry/schema';
import { PAGE_SIZE } from '@/features/list/feed';
import { useInfiniteFeed } from '@/features/list/useInfiniteFeed';
import { triggerIntersection, uninstallIntersectionObserver } from '@/test/intersection-observer';

function makeEntries(count: number): Entry[] {
  return Array.from({ length: count }, (_, index) => {
    const createdAt = new Date(2026, 11, 7, 12, 0, 0);
    createdAt.setMinutes(createdAt.getMinutes() - index);
    const iso = createdAt.toISOString();
    return {
      id: `entry-${String(index)}`,
      createdAt: iso,
      updatedAt: iso,
      title: `запись ${String(index)}`,
      mood: 'good',
      doc: emptyDoc(),
      text: '',
    };
  });
}

interface HookProps {
  readonly entries: readonly Entry[];
  readonly filter: EntryFilter;
}

function renderFeed(entries: readonly Entry[], filter: EntryFilter = EMPTY_FILTER) {
  return renderHook(
    ({ entries: current, filter: currentFilter }: HookProps) =>
      useInfiniteFeed(current, currentFilter),
    { initialProps: { entries, filter } },
  );
}

describe('useInfiniteFeed', () => {
  it('первая порция — PAGE_SIZE, дальше есть что грузить', () => {
    const { result } = renderFeed(makeEntries(120));

    expect(result.current.feed.shown).toBe(PAGE_SIZE);
    expect(result.current.feed.total).toBe(120);
    expect(result.current.hasMore).toBe(true);
  });

  it('loadMore добавляет ровно одну порцию', () => {
    const { result } = renderFeed(makeEntries(120));

    act(() => {
      result.current.loadMore();
    });

    expect(result.current.feed.shown).toBe(PAGE_SIZE * 2);
  });

  it('когда всё загружено, hasMore выключается', () => {
    const { result } = renderFeed(makeEntries(3));

    expect(result.current.feed.shown).toBe(3);
    expect(result.current.hasMore).toBe(false);
  });

  it('пересечение сентинела подгружает порцию', () => {
    const { result } = renderFeed(makeEntries(120));
    const sentinel = document.createElement('button');
    act(() => {
      result.current.sentinelRef(sentinel);
    });

    act(() => {
      triggerIntersection();
    });

    expect(result.current.feed.shown).toBe(PAGE_SIZE * 2);
  });

  it('без IntersectionObserver кнопка «Показать ещё» остаётся рабочим путём', () => {
    uninstallIntersectionObserver();
    const { result } = renderFeed(makeEntries(120));
    const sentinel = document.createElement('button');

    expect(() => {
      act(() => {
        result.current.sentinelRef(sentinel);
      });
    }).not.toThrow();

    act(() => {
      result.current.loadMore();
    });

    expect(result.current.feed.shown).toBe(PAGE_SIZE * 2);
  });

  it('смена фильтра сбрасывает окно к первой порции', () => {
    const entries = makeEntries(120);
    const { result, rerender } = renderFeed(entries);

    act(() => {
      result.current.loadMore();
    });
    expect(result.current.feed.shown).toBe(PAGE_SIZE * 2);

    rerender({ entries, filter: { moods: ['good'], period: 'all' } });

    expect(result.current.feed.shown).toBe(PAGE_SIZE);
  });

  it('новая идентичность entries (автосейв) окно НЕ сбрасывает', () => {
    const entries = makeEntries(120);
    const { result, rerender } = renderFeed(entries);

    act(() => {
      result.current.loadMore();
    });

    rerender({ entries: entries.map((entry) => ({ ...entry })), filter: EMPTY_FILTER });

    expect(result.current.feed.shown).toBe(PAGE_SIZE * 2);
  });

  it('revealEntry достраивает окно до нужной записи, но не сужает его', () => {
    const entries = makeEntries(120);
    const { result } = renderFeed(entries);

    act(() => {
      result.current.revealEntry('entry-80');
    });
    expect(result.current.feed.shown).toBe(81);

    act(() => {
      result.current.revealEntry('entry-2');
    });
    expect(result.current.feed.shown).toBe(81);
  });

  it('revealEntry игнорирует запись, скрытую фильтром', () => {
    const { result } = renderFeed(makeEntries(120));

    act(() => {
      result.current.revealEntry('нет такой');
    });

    expect(result.current.feed.shown).toBe(PAGE_SIZE);
  });
});
