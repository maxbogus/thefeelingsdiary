import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { emptyDoc, type Entry, type Mood } from '@/entities/entry/schema';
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
  readonly selectedMood?: Mood | null;
  readonly onSelect?: (id: string) => void;
  readonly onQuickMood?: (mood: Mood) => void;
  readonly onDelete?: (id: string) => void;
}

function renderList(options: RenderOptions = {}): void {
  render(
    <EntryList
      entries={options.entries ?? []}
      selectedId={options.selectedId ?? null}
      selectedMood={options.selectedMood ?? null}
      onSelect={options.onSelect ?? noop}
      onQuickMood={options.onQuickMood ?? noop}
      onDelete={options.onDelete ?? noop}
    />,
  );
}

describe('EntryList', () => {
  it('показывает месячные заголовки и карточки записей', () => {
    renderList({
      entries: [
        makeEntry('декабрь'),
        makeEntry('ноябрь', { createdAt: new Date(2026, 10, 2).toISOString() }),
      ],
    });

    expect(screen.getByRole('heading', { name: 'Дневник чувств' })).toBeVisible();
    expect(screen.getByText(/Декабрь 2026/)).toBeVisible();
    expect(screen.getByText(/Ноябрь 2026/)).toBeVisible();
    expect(screen.getByText('декабрь')).toBeVisible();
  });

  it('создаёт запись одним касанием по настроению (US-3)', async () => {
    const user = userEvent.setup();
    const onQuickMood = vi.fn();
    renderList({ onQuickMood });

    await user.click(screen.getByRole('button', { name: 'Плохо' }));

    expect(onQuickMood).toHaveBeenCalledWith('terrible');
  });

  it('показывает настроение открытой записи в быстрой панели (TFD-1.20)', () => {
    renderList({ entries: [makeEntry('запись')], selectedId: 'запись', selectedMood: 'normal' });

    expect(screen.getByRole('button', { name: 'Нормально' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Хорошо' })).toHaveAttribute('aria-pressed', 'false');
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
