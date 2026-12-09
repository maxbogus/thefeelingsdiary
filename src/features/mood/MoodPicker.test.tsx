import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Mood } from '@/entities/entry/schema';
import { MoodPicker } from '@/features/mood/MoodPicker';

function renderPicker(value: Mood | null = null, onChange = vi.fn()): void {
  render(<MoodPicker value={value} onChange={onChange} />);
}

describe('MoodPicker', () => {
  it('показывает три настроения и «Без настроения»', () => {
    renderPicker();

    expect(screen.getByRole('group', { name: 'Настроение' })).toBeVisible();
    for (const label of ['Хорошо', 'Нормально', 'Плохо', 'Без настроения']) {
      expect(screen.getByRole('button', { name: label })).toBeVisible();
    }
  });

  it('отмечает выбранное настроение через aria-pressed', () => {
    renderPicker('good');

    expect(screen.getByRole('button', { name: 'Хорошо' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Плохо' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Без настроения' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('выбирает настроение по клику', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderPicker(null, onChange);

    await user.click(screen.getByRole('button', { name: 'Плохо' }));

    expect(onChange).toHaveBeenCalledWith('terrible');
  });

  it('снимает настроение повторным тапом по активному чипу', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderPicker('normal', onChange);

    await user.click(screen.getByRole('button', { name: 'Нормально' }));

    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('«Без настроения» сбрасывает выбор в null', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderPicker('good', onChange);

    await user.click(screen.getByRole('button', { name: 'Без настроения' }));

    expect(onChange).toHaveBeenCalledWith(null);
  });
});
