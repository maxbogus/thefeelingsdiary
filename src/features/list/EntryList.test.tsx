import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('EntryList', () => {
  it('показывает месячные заголовки и карточки записей', () => {
    render(
      <EntryList
        entries={[
          makeEntry('декабрь'),
          makeEntry('ноябрь', { createdAt: new Date(2026, 10, 2).toISOString() }),
        ]}
        selectedId={null}
        onSelect={noop}
        onCreate={noop}
        onDelete={noop}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Дневник чувств' })).toBeVisible();
    expect(screen.getByText(/Декабрь 2026/)).toBeVisible();
    expect(screen.getByText(/Ноябрь 2026/)).toBeVisible();
    expect(screen.getByText('декабрь')).toBeVisible();
  });

  it('создаёт запись одним касанием по настроению (US-3)', async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn();
    render(
      <EntryList
        entries={[]}
        selectedId={null}
        onSelect={noop}
        onCreate={onCreate}
        onDelete={noop}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Плохо' }));

    expect(onCreate).toHaveBeenCalledWith('terrible');
  });

  it('удаляет только после подтверждения', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);

    render(
      <EntryList
        entries={[makeEntry('запись')]}
        selectedId={null}
        onSelect={noop}
        onCreate={noop}
        onDelete={onDelete}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Удалить' }));
    expect(confirm).toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    await user.click(screen.getByRole('button', { name: 'Удалить' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('открывает запись по клику на карточку', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();

    render(
      <EntryList
        entries={[makeEntry('запись')]}
        selectedId={null}
        onSelect={onSelect}
        onCreate={noop}
        onDelete={noop}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Открыть запись запись' }));
    expect(onSelect).toHaveBeenCalledWith('запись');
  });

  it('корректно показывает запись без текста и без настроения', () => {
    render(
      <EntryList
        entries={[makeEntry('пустая', { title: '', mood: null })]}
        selectedId={null}
        onSelect={noop}
        onCreate={noop}
        onDelete={noop}
      />,
    );

    expect(screen.getByText('Без названия')).toBeVisible();
    expect(screen.getByText('Пустая запись')).toBeVisible();
    expect(screen.getByLabelText('Настроение не выбрано')).toBeVisible();
  });

  it('подсвечивает выбранную запись фоном, а не рамкой (TFD-1.17)', () => {
    render(
      <EntryList
        entries={[makeEntry('выбранная')]}
        selectedId="выбранная"
        onSelect={noop}
        onCreate={noop}
        onDelete={noop}
      />,
    );

    const row = screen.getByRole('button', { name: 'Открыть запись выбранная' }).closest('li');
    expect(row).toHaveClass('entry--active');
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
