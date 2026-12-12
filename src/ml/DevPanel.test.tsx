import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { makeProbe } from '@/ml/__fixtures__/probe';
import { DevPanel } from '@/ml/DevPanel';

describe('DevPanel (TFD-1.12)', () => {
  it('показывает ступень, причину и все числа пробы', () => {
    render(
      <DevPanel
        mlState={{
          tier: 'T1',
          downgraded: 'no-webgpu',
          probe: makeProbe({ gpu: false, matmulMs: 42.5 }),
          decidedAt: '2026-12-09T10:00:00.000Z',
        }}
      />,
    );

    const panel = screen.getByRole('complementary', { name: 'ML capability probe' });
    expect(panel).toHaveTextContent('T1');
    expect(panel).toHaveTextContent('no-webgpu');
    expect(panel).toHaveTextContent('42.5 мс');
    expect(panel).toHaveTextContent('8 ГиБ');
    expect(panel).toHaveTextContent('8 потоков');
    expect(panel).toHaveTextContent('4g');
    expect(panel).toHaveTextContent('WebGPU');
    // storage: обе величины отформатированы в байтах с единицей.
    expect(panel).toHaveTextContent('КБ');
    expect(panel).toHaveTextContent('decidedAt');
    // Политика паков (TFD-2.9): сильная проба → полный набор.
    expect(panel).toHaveTextContent('Политика паков');
    expect(panel).toHaveTextContent('full');
    expect(panel).toHaveTextContent('semantic');
  });

  it('слабое устройство скрывает тяжёлые паки (light-only)', () => {
    render(
      <DevPanel
        mlState={{
          tier: 'T1',
          downgraded: 'low-memory',
          probe: makeProbe({ deviceMemory: 4, hardwareConcurrency: 2 }),
          decidedAt: '2026-12-09T10:00:00.000Z',
        }}
      />,
    );

    const panel = screen.getByRole('complementary', { name: 'ML capability probe' });
    expect(panel).toHaveTextContent('light-only');
    expect(panel).toHaveTextContent('mood');
    // Тяжёлые категории не предлагаются вовсе.
    expect(panel).not.toHaveTextContent('semantic');
    expect(panel).not.toHaveTextContent('emotions');
  });

  it('до готовности пробы показывает ожидание', () => {
    render(<DevPanel mlState={null} />);

    const panel = screen.getByRole('complementary', { name: 'ML capability probe' });
    expect(panel).toHaveTextContent('ожидание');
  });

  it('по умолчанию свёрнута и раскрывается по клику на заголовок', async () => {
    const user = userEvent.setup();
    render(
      <DevPanel
        mlState={{
          tier: 'T2',
          downgraded: null,
          probe: makeProbe(),
          decidedAt: '2026-12-09T10:00:00.000Z',
        }}
      />,
    );

    const details = document.querySelector('details');
    expect(details).not.toBeNull();
    // Свёрнута по умолчанию: у `<details>` нет атрибута `open`.
    expect(details).not.toHaveAttribute('open');

    await user.click(screen.getByText(/ML probe: ступень/));
    expect(details).toHaveAttribute('open');
  });
});
