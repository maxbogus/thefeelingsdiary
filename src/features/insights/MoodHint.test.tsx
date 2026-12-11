import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MoodHint } from '@/features/insights/MoodHint';

describe('MoodHint (TFD-2.4)', () => {
  it('показывает настроение и источник «модель»', () => {
    render(<MoodHint mood="good" source="model" onApply={vi.fn()} />);
    expect(screen.getByText(/Похоже на «Хорошо»/)).toBeInTheDocument();
    expect(screen.getByText('модель')).toBeInTheDocument();
  });

  it('источник «правила» для T0', () => {
    render(<MoodHint mood="terrible" source="rules" onApply={vi.fn()} />);
    expect(screen.getByText('правила')).toBeInTheDocument();
    expect(screen.getByText(/Похоже на «Плохо»/)).toBeInTheDocument();
  });

  it('применяет настроение по кнопке', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(<MoodHint mood="normal" source="rules" onApply={onApply} />);
    await user.click(screen.getByRole('button', { name: 'Применить' }));
    expect(onApply).toHaveBeenCalledTimes(1);
  });
});
