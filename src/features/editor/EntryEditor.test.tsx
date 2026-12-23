import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { emptyDoc, type Entry } from '@/entities/entry/schema';
import { EntryEditor } from '@/features/editor/EntryEditor';
import { sha256Hex } from '@/ml/hash';
import { PACKS } from '@/ml/packs';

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
    render(
      <EntryEditor entry={makeEntry()} onSave={vi.fn()} onClose={vi.fn()} onDelete={vi.fn()} />,
    );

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
    render(
      <EntryEditor entry={makeEntry()} onSave={onSave} onClose={vi.fn()} onDelete={vi.fn()} />,
    );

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
    render(
      <EntryEditor entry={makeEntry()} onSave={onSave} onClose={vi.fn()} onDelete={vi.fn()} />,
    );

    await user.click(screen.getByRole('button', { name: 'Плохо' }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
    }, AUTOSAVE_WAIT);
    expect(onSave.mock.calls[0]?.[0]).toEqual({ mood: 'terrible' });
    expect(screen.getByRole('button', { name: 'Плохо' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('снимает настроение повторным тапом по активному чипу', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(
      <EntryEditor entry={makeEntry()} onSave={onSave} onClose={vi.fn()} onDelete={vi.fn()} />,
    );

    // makeEntry() заводит mood: 'normal' — тап по «Нормально» должен снять выбор.
    await user.click(screen.getByRole('button', { name: 'Нормально' }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
    }, AUTOSAVE_WAIT);
    expect(onSave.mock.calls[0]?.[0]).toEqual({ mood: null });
  });

  it('закрывает редактор по кнопке «К списку»', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <EntryEditor entry={makeEntry()} onSave={vi.fn()} onClose={onClose} onDelete={vi.fn()} />,
    );

    await user.click(screen.getByRole('button', { name: '← К списку' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('дописывает несохранённый патч при размонтировании (TFD-1.19)', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const { unmount } = render(
      <EntryEditor entry={makeEntry()} onSave={onSave} onClose={vi.fn()} onDelete={vi.fn()} />,
    );

    const input = screen.getByLabelText('Заголовок записи');
    await user.clear(input);
    await user.type(input, 'Ок');
    // Закрываем до истечения debounce: без flush последние правки терялись.
    unmount();

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0]?.[0]).toEqual({ title: 'Ок' });
  });

  it('дописывает патч, когда вкладка уходит в фон (TFD-1.19)', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(
      <EntryEditor entry={makeEntry()} onSave={onSave} onClose={vi.fn()} onDelete={vi.fn()} />,
    );

    await user.type(screen.getByLabelText('Заголовок записи'), '!');
    window.dispatchEvent(new Event('pagehide'));

    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('удаляет запись из редактора (TFD-1.22)', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    render(
      <EntryEditor entry={makeEntry()} onSave={vi.fn()} onClose={vi.fn()} onDelete={onDelete} />,
    );

    await user.click(screen.getByRole('button', { name: 'Удалить' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('показывает подсказку из кэша и применяет настроение (TFD-2.4)', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const text = 'хороший день';
    const analysis = {
      textHash: await sha256Hex(text),
      source: 'model' as const,
      mood: 'good' as const,
      confidence: 0.9,
      provenance: {
        model: PACKS.mood.modelId,
        revision: PACKS.mood.revision,
        dtype: PACKS.mood.manifestDtype,
      },
      createdAt: '2026-12-11T09:00:00.000Z',
    };
    render(
      <EntryEditor
        entry={makeEntry({ text, mood: null, analysis })}
        consent="granted"
        tier="T1"
        onSave={onSave}
        onClose={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    // Кэш-хит: подсказка появляется после idle, без обращения к воркеру.
    expect(await screen.findByText(/Похоже на «Хорошо»/, {}, { timeout: 3000 })).toBeVisible();
    expect(screen.getByText('модель')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Применить' }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({ mood: 'good' });
    }, AUTOSAVE_WAIT);
    // После применения настроение задано — подсказка переходит в «Совпало»,
    // а кнопки «Применить» больше нет (TFD-2.12).
    expect(screen.getByText(/Совпало с подсказкой: «Хорошо»/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Применить' })).not.toBeInTheDocument();
  });

  it('показывает дельту, когда ручной выбор расходится с подсказкой (TFD-2.12)', async () => {
    const user = userEvent.setup();
    const text = 'хороший день';
    const analysis = {
      textHash: await sha256Hex(text),
      source: 'model' as const,
      mood: 'good' as const,
      confidence: 0.9,
      provenance: {
        model: PACKS.mood.modelId,
        revision: PACKS.mood.revision,
        dtype: PACKS.mood.manifestDtype,
      },
      createdAt: '2026-12-11T09:00:00.000Z',
    };
    render(
      <EntryEditor
        entry={makeEntry({ text, mood: null, analysis })}
        consent="granted"
        tier="T1"
        onSave={vi.fn()}
        onClose={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    // Подсказка «Хорошо» из кэша появляется после idle.
    expect(await screen.findByText(/Похоже на «Хорошо»/, {}, { timeout: 3000 })).toBeVisible();

    // Ручной выбор «Плохо» не перетирается — вместо догадки показываем дельту.
    await user.click(screen.getByRole('button', { name: 'Плохо' }));

    expect(screen.getByText(/Вы выбрали «Плохо», подсказка — «Хорошо»/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Применить' })).not.toBeInTheDocument();
  });

  it('извлекает ghost-тег из тела, но без клика не добавляет его (Фаза 4)', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(
      <EntryEditor
        entry={makeEntry({ text: 'встретил #Маша' })}
        onSave={onSave}
        onClose={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    const addButton = await screen.findByRole(
      'button',
      { name: 'Добавить тег Маша' },
      { timeout: 2000 },
    );
    // Без клика запись не меняется — авто-добавления нет.
    expect(onSave).not.toHaveBeenCalled();

    await user.click(addButton);
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({ tags: ['маша'] });
    }, AUTOSAVE_WAIT);
  });

  it('отклонение ghost-тега зовёт onRejectTag (Фаза 4)', async () => {
    const user = userEvent.setup();
    const onRejectTag = vi.fn();
    render(
      <EntryEditor
        entry={makeEntry({ text: 'встретил #Маша' })}
        onSave={vi.fn()}
        onClose={vi.fn()}
        onDelete={vi.fn()}
        onRejectTag={onRejectTag}
      />,
    );

    const rejectButton = await screen.findByRole(
      'button',
      { name: 'Скрыть подсказку Маша' },
      { timeout: 2000 },
    );
    await user.click(rejectButton);
    expect(onRejectTag).toHaveBeenCalledWith('маша');
  });
});
