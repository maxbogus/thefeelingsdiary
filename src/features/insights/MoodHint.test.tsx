import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MoodHint } from '@/features/insights/MoodHint';

describe('MoodHint (TFD-2.4, дельта — TFD-2.12)', () => {
  it('без выбора: догадка, источник «модель» и кнопка «Применить»', () => {
    render(<MoodHint mood="good" source="model" selected={null} onApply={vi.fn()} />);
    expect(screen.getByText(/Похоже на «Хорошо»/)).toBeInTheDocument();
    expect(screen.getByText('модель')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Применить' })).toBeInTheDocument();
  });

  it('источник «правила» для T0', () => {
    render(<MoodHint mood="terrible" source="rules" selected={null} onApply={vi.fn()} />);
    expect(screen.getByText('правила')).toBeInTheDocument();
    expect(screen.getByText(/Похоже на «Плохо»/)).toBeInTheDocument();
  });

  it('применяет настроение по кнопке', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(<MoodHint mood="normal" source="rules" selected={null} onApply={onApply} />);
    await user.click(screen.getByRole('button', { name: 'Применить' }));
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('выбор совпал с подсказкой: «Совпало», без кнопки', () => {
    render(<MoodHint mood="good" source="model" selected="good" onApply={vi.fn()} />);
    expect(screen.getByText(/Совпало с подсказкой: «Хорошо»/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Применить' })).not.toBeInTheDocument();
  });

  it('выбор расходится с подсказкой: показывает дельту, без кнопки', () => {
    render(<MoodHint mood="good" source="model" selected="terrible" onApply={vi.fn()} />);
    expect(screen.getByText(/Вы выбрали «Плохо», подсказка — «Хорошо»/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Применить' })).not.toBeInTheDocument();
  });
});
