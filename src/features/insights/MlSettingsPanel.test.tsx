import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MlSettingsPanel } from '@/features/insights/MlSettingsPanel';
import { DEFAULT_SETTINGS } from '@/ml/settings';
import type { MlState } from '@/ml/state';

const mlState = {
  tier: 'T1',
  downgraded: 'slow-p95',
  probe: {},
  decidedAt: '2026-12-13T00:00:00Z',
} as unknown as MlState;

describe('MlSettingsPanel (TFD-3.4)', () => {
  it('показывает ступень лестницы и причину спуска', () => {
    render(
      <MlSettingsPanel
        settings={DEFAULT_SETTINGS}
        mlState={mlState}
        onChange={() => undefined}
        onResetCache={() => undefined}
      />,
    );
    expect(screen.getByText(/Ступень: T1/)).toBeInTheDocument();
    expect(screen.getByText(/slow-p95/)).toBeInTheDocument();
  });

  it('тумблер «не предлагать» шлёт onChange с noSuggest: true', async () => {
    const onChange = vi.fn();
    render(
      <MlSettingsPanel
        settings={DEFAULT_SETTINGS}
        mlState={null}
        onChange={onChange}
        onResetCache={() => undefined}
      />,
    );
    await userEvent.click(screen.getByRole('checkbox'));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ noSuggest: true }));
  });

  it('кнопка «Сбросить кэш анализа» вызывает onResetCache', async () => {
    const onResetCache = vi.fn();
    render(
      <MlSettingsPanel
        settings={DEFAULT_SETTINGS}
        mlState={null}
        onChange={() => undefined}
        onResetCache={onResetCache}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: /Сбросить кэш/ }));
    expect(onResetCache).toHaveBeenCalledTimes(1);
  });
});
