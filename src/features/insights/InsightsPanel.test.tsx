import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { emptyDoc, type Entry, type Mood } from '@/entities/entry/schema';
import { InsightsPanel } from '@/features/insights/InsightsPanel';

function makeEntry(id: string, createdAt: string, mood: Mood | null): Entry {
  return { id, createdAt, updatedAt: createdAt, title: id, mood, doc: emptyDoc(), text: '' };
}

const localIso = (year: number, monthIndex: number, day: number): string =>
  new Date(year, monthIndex, day, 12, 0, 0).toISOString();

describe('InsightsPanel (TFD-2.13)', () => {
  it('без записей показывает пустое состояние', () => {
    render(<InsightsPanel entries={[]} />);

    expect(screen.getByText(/Записей пока нет/)).toBeInTheDocument();
  });

  it('показывает доминирующее настроение по годам и месяцам', () => {
    const entries = [
      makeEntry('a', localIso(2026, 11, 7), 'good'),
      makeEntry('b', localIso(2026, 11, 3), 'good'),
      makeEntry('c', localIso(2026, 11, 1), 'terrible'),
    ];

    render(<InsightsPanel entries={entries} />);

    expect(screen.getByRole('heading', { name: 'По годам' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'По месяцам' })).toBeInTheDocument();
    expect(screen.getByText('2026')).toBeInTheDocument();
    expect(screen.getByText('Декабрь 2026')).toBeInTheDocument();
    expect(screen.getAllByText('Хорошо').length).toBeGreaterThan(0);
    expect(screen.getAllByText('3 записи')).toHaveLength(2);
  });

  it('все записи без настроения → «Без настроения»', () => {
    const entries = [makeEntry('a', localIso(2026, 11, 7), null)];

    render(<InsightsPanel entries={entries} />);

    expect(screen.getAllByText('Без настроения').length).toBeGreaterThan(0);
    expect(screen.getAllByText('1 запись')).toHaveLength(2);
  });

  it('секции анализа сворачиваются и разворачиваются (details/summary)', () => {
    const entries = [makeEntry('a', localIso(2026, 11, 7), 'good')];
    const { container } = render(<InsightsPanel entries={entries} />);

    const details = container.querySelector('details.insights__section');
    expect(details).not.toBeNull();
    expect(details?.hasAttribute('open')).toBe(true);

    const summary = details?.querySelector('summary');
    expect(summary).not.toBeNull();
    if (summary !== null && summary !== undefined) fireEvent.click(summary);
    expect(details?.hasAttribute('open')).toBe(false);
  });

  it('год в пикселях: фиксированные 31 клетки, февраль невисокосного — 28 + 3 пустых', () => {
    const entries = [makeEntry('a', localIso(2023, 1, 10), 'good')];
    const { container } = render(<InsightsPanel entries={entries} />);

    const feb = container.querySelectorAll('.pixels__row')[1];
    expect(feb).toBeDefined();
    expect(feb?.querySelectorAll('.pixels__cell').length).toBe(31);
    expect(feb?.querySelectorAll('.pixels__cell--empty').length).toBe(3);
  });

  it('год в пикселях: високосный год — февраль 29 дней (2 пустых слота)', () => {
    const entries = [makeEntry('a', localIso(2024, 1, 10), 'good')];
    const { container } = render(<InsightsPanel entries={entries} />);

    const feb = container.querySelectorAll('.pixels__row')[1];
    expect(feb?.querySelectorAll('.pixels__cell').length).toBe(31);
    expect(feb?.querySelectorAll('.pixels__cell--empty').length).toBe(2);
  });

  it('показывает топ тегов и метрики тегов (Фаза 6)', () => {
    const entries = [
      { ...makeEntry('a', localIso(2026, 11, 7), 'good'), tags: ['маша'] },
      { ...makeEntry('b', localIso(2026, 11, 3), 'good'), tags: ['маша', 'работа'] },
    ];
    render(
      <InsightsPanel
        entries={entries}
        tags={[{ key: 'маша', display: 'Маша', group: null, kind: 'person', createdAt: 1 }]}
        ghostStats={{ confirmed: 3, rejected: 1 }}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Топ тегов' })).toBeInTheDocument();
    expect(screen.getAllByText('Маша').length).toBeGreaterThan(0);
    expect(screen.getByText('2 из 2')).toBeInTheDocument();
    expect(screen.getByText('75% (3 из 4)')).toBeInTheDocument();
  });
});
