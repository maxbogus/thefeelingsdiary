import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ThemePicker } from '@/features/theme/ThemePicker';

describe('ThemePicker', () => {
  it('показывает три опции и статус активной темы', () => {
    render(<ThemePicker theme="light" onChange={vi.fn()} />);

    const group = screen.getByRole('radiogroup', { name: 'Выбор темы' });
    expect(group).toBeVisible();
    expect(screen.getByRole('radio', { name: 'Светлая' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Тёмная' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Как в системе' })).not.toBeChecked();
    expect(screen.getByText('Включена светлая тема')).toBeVisible();
  });

  it('отмечает выбранную тему как активную и сообщает о смене', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ThemePicker theme="light" onChange={onChange} />);

    await user.click(screen.getByRole('radio', { name: 'Тёмная' }));
    expect(onChange).toHaveBeenCalledWith('dark');
  });

  it('для system показывает подсказку о следовании системе', () => {
    render(<ThemePicker theme="system" onChange={vi.fn()} />);

    expect(screen.getByText('Тема следует настройкам устройства')).toBeVisible();
    expect(screen.getByRole('radio', { name: 'Как в системе' })).toBeChecked();
    expect(document.querySelector('.theme-picker__option[data-active="true"]')).not.toBeNull();
  });
});
