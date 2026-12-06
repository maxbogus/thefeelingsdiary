import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { emptyDoc, type Entry } from '@/entities/entry/schema';
import { EntryEditor } from '@/features/editor/EntryEditor';

/**
 * Автосейв проверяем на реальных таймерах: `vi.useFakeTimers()` конфликтует с
 * планировщиком ProseMirror и подвешивает userEvent. Debounce 500 мс, поэтому
 * ожидание ограничено 2 с.
 */

const AUTOSAVE_WAIT = { timeout: 2000 };

function makeEntry(overrides: Partial<Entry> = {}): Entry {
  return {
    id: 'entry-1',
    createdAt: '2026-12-07T09:00:00.000Z',
    updatedAt: '2026-12-07T09:00:00.000Z',
    title: 'Старый заголовок',
    mood: 'normal',
    doc: emptyDoc(),
    text: '',
    ...overrides,
  };
}

describe('EntryEditor', () => {
  it('показывает заголовок, настроение и тулбар паритета', () => {
    render(<EntryEditor entry={makeEntry()} onSave={vi.fn()} onClose={vi.fn()} />);

    expect(screen.getByLabelText('Заголовок записи')).toHaveValue('Старый заголовок');
    expect(screen.getByRole('button', { name: 'Нормально' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    const toolbar = screen.getByRole('toolbar', { name: 'Форматирование' });
    for (const label of [
      'Жирный',
      'Курсив',
      'Подчёркнутый',
      'Код в строке',
      'Цитата',
      'Блок кода',
      'Маркированный список',
      'Нумерованный список',
      'Отменить',
      'Повторить',
    ]) {
      expect(within(toolbar).getByRole('button', { name: label })).toBeVisible();
    }
    expect(within(toolbar).getByRole('combobox', { name: 'Уровень заголовка' })).toBeVisible();
  });

  it('сохраняет заголовок одним патчем после debounce', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<EntryEditor entry={makeEntry()} onSave={onSave} onClose={vi.fn()} />);

    const input = screen.getByLabelText('Заголовок записи');
    await user.clear(input);
    await user.type(input, 'Новый');

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
    }, AUTOSAVE_WAIT);
    expect(onSave.mock.calls[0]?.[0]).toEqual({ title: 'Новый' });
  });

  it('сохраняет настроение отдельным патчем', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<EntryEditor entry={makeEntry()} onSave={onSave} onClose={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Плохо' }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
    }, AUTOSAVE_WAIT);
    expect(onSave.mock.calls[0]?.[0]).toEqual({ mood: 'terrible' });
    expect(screen.getByRole('button', { name: 'Плохо' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('закрывает редактор по кнопке «К списку»', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<EntryEditor entry={makeEntry()} onSave={vi.fn()} onClose={onClose} />);

    await user.click(screen.getByRole('button', { name: '← К списку' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
