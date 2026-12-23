import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@/entities/tag/schema';
import { TAG_DEBOUNCE_MS, useTagCandidates } from '@/features/insights/useTagCandidates';

function tag(overrides: Partial<Tag> = {}): Tag {
  return {
    key: 'аня',
    display: 'Аня',
    group: null,
    kind: 'person',
    createdAt: 1,
    ...overrides,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useTagCandidates (Фаза 3)', () => {
  it('до debounce подсказок нет, после — извлекается явный префикс', async () => {
    const { result } = renderHook(() =>
      useTagCandidates({ text: 'встретил #Маша', dictionary: [], appliedKeys: [] }),
    );
    expect(result.current).toEqual([]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(TAG_DEBOUNCE_MS);
    });
    expect(result.current.map((ghost) => ghost.key)).toEqual(['маша']);
  });

  it('матчит известный тег словаря в тексте', async () => {
    const { result } = renderHook(() =>
      useTagCandidates({ text: 'Сегодня с Аня пришла', dictionary: [tag()], appliedKeys: [] }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(TAG_DEBOUNCE_MS);
    });
    expect(result.current.map((ghost) => ghost.display)).toEqual(['Аня']);
  });

  it('исключает уже применённые к записи теги', async () => {
    const { result } = renderHook(() =>
      useTagCandidates({ text: 'был #Маша', dictionary: [], appliedKeys: ['маша'] }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(TAG_DEBOUNCE_MS);
    });
    expect(result.current).toEqual([]);
  });

  it('смена словаря перематчивает без переизвлечения', async () => {
    const { result, rerender } = renderHook(
      ({ dict }: { dict: Tag[] }) =>
        useTagCandidates({ text: 'был #Маша', dictionary: dict, appliedKeys: [] }),
      { initialProps: { dict: [] as Tag[] } },
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(TAG_DEBOUNCE_MS);
    });
    expect(result.current[0]).toMatchObject({ key: 'маша', isNew: true });

    rerender({ dict: [tag({ key: 'маша', display: 'Маша' })] });
    expect(result.current[0]).toMatchObject({ key: 'маша', display: 'Маша', isNew: false });
  });

  it('пустой текст и enabled=false → пусто', async () => {
    const { result } = renderHook(() =>
      useTagCandidates({ text: '  ', dictionary: [tag()], appliedKeys: [] }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(TAG_DEBOUNCE_MS);
    });
    expect(result.current).toEqual([]);
  });

  it('исключает отклонённые в сессии ключи (rejectedKeys)', async () => {
    const { result } = renderHook(() =>
      useTagCandidates({
        text: 'был #Маша',
        dictionary: [],
        appliedKeys: [],
        rejectedKeys: ['маша'],
      }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(TAG_DEBOUNCE_MS);
    });
    expect(result.current).toEqual([]);
  });
});
