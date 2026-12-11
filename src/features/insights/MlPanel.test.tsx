import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MlPanel } from '@/features/insights/MlPanel';

const SIZE = '29.4 МБ (CPU) · 58.5 МБ (GPU)';

describe('MlPanel (TFD-2.3)', () => {
  it('до согласия: размер, бейдж «локально», Разрешить/Не сейчас', async () => {
    const user = userEvent.setup();
    const onAllow = vi.fn();
    const onRefuse = vi.fn();
    render(
      <MlPanel
        consent={null}
        sizeLabel={SIZE}
        onAllow={onAllow}
        onRefuse={onRefuse}
        onDisable={vi.fn()}
      />,
    );

    const panel = screen.getByRole('region', { name: 'Анализ на устройстве' });
    expect(panel).toHaveTextContent('локально');
    expect(panel).toHaveTextContent('58.5 МБ');

    await user.click(screen.getByRole('button', { name: 'Разрешить' }));
    expect(onAllow).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Не сейчас' }));
    expect(onRefuse).toHaveBeenCalledTimes(1);
  });

  it('включено: показывает «Включено» и Отключить', async () => {
    const user = userEvent.setup();
    const onDisable = vi.fn();
    render(
      <MlPanel
        consent="granted"
        sizeLabel={SIZE}
        onAllow={vi.fn()}
        onRefuse={vi.fn()}
        onDisable={onDisable}
      />,
    );

    expect(screen.getByText(/Включено/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Отключить' }));
    expect(onDisable).toHaveBeenCalledTimes(1);
  });

  it('выключено: даёт включить', async () => {
    const user = userEvent.setup();
    const onAllow = vi.fn();
    render(
      <MlPanel
        consent="refused"
        sizeLabel={SIZE}
        onAllow={onAllow}
        onRefuse={vi.fn()}
        onDisable={vi.fn()}
      />,
    );

    expect(screen.getByText(/Выключено/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Включить' }));
    expect(onAllow).toHaveBeenCalledTimes(1);
  });
});
