import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EMPTY_FILTER, type EntryFilter } from '@/entities/entry/filter';
import { emptyDoc, type Entry } from '@/entities/entry/schema';
import { EntryList } from '@/features/list/EntryList';
import { formatDate, preview } from '@/features/list/entry-format';

function makeEntry(id: string, overrides: Partial<Entry> = {}): Entry {
  const createdAt = new Date(2026, 11, 7, 12, 0, 0).toISOString();
  return {
    id,
    createdAt,
    updatedAt: createdAt,
    title: id,
    mood: 'good',
    doc: emptyDoc(),
    text: '',
    ...overrides,
  };
}

const noop = (): void => {
  /* пусто */
};

interface RenderOptions {
  readonly entries?: readonly Entry[];
  readonly selectedId?: string | null;
  readonly filter?: EntryFilter;
  readonly onFilterChange?: (filter: EntryFilter) => void;
  readonly onCreate?: () => void;
  readonly onSelect?: (id: string) => void;
  readonly onDelete?: (id: string) => void;
}

function renderList(options: RenderOptions = {}): void {
  render(
    <EntryList
      entries={options.entries ?? []}
      selectedId={options.selectedId ?? null}
      filter={options.filter ?? EMPTY_FILTER}
      onFilterChange={options.onFilterChange ?? noop}
      onCreate={options.onCreate ?? noop}
      onSelect={options.onSelect ?? noop}
      onDelete={options.onDelete ?? noop}
    />,
  );
}

/** Порция записей одного дня: нужна, чтобы перейти через PAGE_SIZE. */
function manyEntries(count: number): Entry[] {
  return Array.from({ length: count }, (_, index) =>
    makeEntry(`запись-${String(index)}`, {
      createdAt: new Date(2026, 11, 7, 12, 0, 0 - index).toISOString(),
    }),
  );
}

describe('EntryList', () => {
  it('показывает месячные и дневные заголовки и карточки записей', () => {
    renderList({
      entries: [
        makeEntry('декабрь'),
        makeEntry('ноябрь', { createdAt: new Date(2026, 10, 2).toISOString() }),
      ],
    });

    expect(screen.getByText(/Декабрь 2026/)).toBeVisible();
    expect(screen.getByText(/Ноябрь 2026/)).toBeVisible();
    expect(screen.getByRole('heading', { level: 3, name: /2 ноября/ })).toBeVisible();
    expect(screen.getByText('декабрь')).toBeVisible();
  });

  it('удаляет по отдельной кнопке, не открывая запись (TFD-1.22)', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    const onSelect = vi.fn();
    renderList({ entries: [makeEntry('запись')], onDelete, onSelect });

    await user.click(screen.getByRole('button', { name: /Удалить запись/ }));

    expect(onDelete).toHaveBeenCalledWith('запись');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('открывает запись по клику на карточку', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    renderList({ entries: [makeEntry('запись')], onSelect });

    await user.click(screen.getByRole('button', { name: /Открыть запись «запись»/ }));
    expect(onSelect).toHaveBeenCalledWith('запись');
  });

  it('открывает экран создания по кнопке «Создать запись» (TFD-1.40)', async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn();
    renderList({ onCreate });

    await user.click(screen.getByRole('button', { name: 'Создать запись' }));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it('дата входит в кликабельную область карточки (Fitts, TFD-1.21)', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    renderList({ entries: [makeEntry('запись')], onSelect });

    await user.click(screen.getByText('07.12.2026'));
    expect(onSelect).toHaveBeenCalledWith('запись');
  });

  it('корректно показывает запись без текста и без настроения', () => {
    renderList({ entries: [makeEntry('пустая', { title: '', mood: null })] });

    expect(screen.getByText('Без названия')).toBeVisible();
    expect(screen.getByText('Пустая запись')).toBeVisible();
    // Настроение озвучивается доступным именем карточки: aria-label на span без роли
    // скринридеры игнорируют (TFD-1.26).
    expect(screen.getByRole('button', { name: /Настроение: не выбрано/ })).toBeVisible();
  });

  it('подсвечивает выбранную запись фоном, а не рамкой (TFD-1.17)', () => {
    renderList({ entries: [makeEntry('выбранная')], selectedId: 'выбранная' });

    const row = screen.getByRole('button', { name: /Открыть запись «выбранная»/ }).closest('li');
    expect(row).toHaveClass('entry--active');
  });

  it('объясняет пустое состояние', () => {
    renderList();

    expect(screen.getByText(/Записей пока нет/)).toBeVisible();
  });

  it('фильтрует записи по настроению (TFD-1.31)', () => {
    renderList({
      entries: [makeEntry('хорошая', { mood: 'good' }), makeEntry('плохая', { mood: 'terrible' })],
      filter: { moods: ['terrible'], period: 'all' },
    });

    expect(screen.getByText('плохая')).toBeVisible();
    expect(screen.queryByText('хорошая')).toBeNull();
  });

  it('объясняет пустой результат фильтра и даёт сбросить (TFD-1.31)', async () => {
    const user = userEvent.setup();
    const onFilterChange = vi.fn();
    renderList({
      entries: [makeEntry('хорошая', { mood: 'good' })],
      filter: { moods: ['terrible'], period: 'all' },
      onFilterChange,
    });

    expect(screen.getByText(/Под фильтр ничего не подошло/)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Сбросить фильтр' }));
    expect(onFilterChange).toHaveBeenCalledWith(EMPTY_FILTER);
  });

  it('не оставляет тупика «и ещё N в этом месяце» (TFD-1.32)', () => {
    renderList({ entries: manyEntries(40) });

    expect(screen.queryByText(/и ещё/)).toBeNull();
  });

  it('показывает порцию, счётчик окна и подгружает остаток по кнопке (TFD-1.32)', async () => {
    const user = userEvent.setup();
    renderList({ entries: manyEntries(60) });

    expect(screen.getByText('Показано 50 из 60')).toBeVisible();
    // Счётчик месяца живёт по полному набору, а не по окну.
    expect(screen.getByText('60', { selector: '.month__count' })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Показать ещё 10' }));

    expect(screen.getAllByRole('button', { name: /Открыть запись/ })).toHaveLength(60);
    expect(screen.queryByRole('button', { name: /Показать ещё/ })).toBeNull();
  });

  it('ввод в поиск отдаёт query в onFilterChange (TFD-1.7)', async () => {
    const user = userEvent.setup();
    const onFilterChange = vi.fn();
    renderList({ entries: [makeEntry('запись')], onFilterChange });

    await user.type(screen.getByRole('searchbox', { name: 'Поиск по записям' }), 'д');

    expect(onFilterChange).toHaveBeenLastCalledWith(expect.objectContaining({ query: 'д' }));
  });

  it('показывает только совпадения и подсвечивает их (TFD-1.7)', () => {
    renderList({
      entries: [
        makeEntry('елка', { title: 'Ёлка', text: 'зимой' }),
        makeEntry('море', { title: 'Море', text: 'летом' }),
      ],
      filter: { moods: [], period: 'all', query: 'елка' },
    });

    expect(screen.queryByText('Море')).toBeNull();
    expect(screen.getByText('Ёлка').tagName).toBe('MARK');
    expect(screen.getByText('Найдено: 1')).toBeVisible();
  });

  it('объясняет пустой результат поиска и даёт сбросить (TFD-1.7)', async () => {
    const user = userEvent.setup();
    const onFilterChange = vi.fn();
    renderList({
      entries: [makeEntry('море', { title: 'Море' })],
      filter: { moods: [], period: 'all', query: 'елка' },
      onFilterChange,
    });

    expect(screen.getByText(/Ничего не найдено по запросу/)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Сбросить поиск' }));
    expect(onFilterChange).toHaveBeenCalledWith(EMPTY_FILTER);
  });
});

describe('preview / formatDate', () => {
  it('схлопывает переносы строк и обрезает длинный текст', () => {
    expect(preview('')).toBe('Пустая запись');
    expect(preview('первая\nвторая')).toBe('первая вторая');
    expect(preview('я'.repeat(200))).toHaveLength(140);
  });

  it('печатает локальную дату без зависимости от локали', () => {
    expect(formatDate(new Date(2026, 11, 7).toISOString())).toBe('07.12.2026');
    expect(formatDate('не дата')).toBe('—');
  });
});
