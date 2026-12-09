import { render, screen } from '@testing-library/react';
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
  });

  it('до готовности пробы показывает ожидание', () => {
    render(<DevPanel mlState={null} />);

    const panel = screen.getByRole('complementary', { name: 'ML capability probe' });
    expect(panel).toHaveTextContent('ожидание');
  });
});
