import { render, screen } from '@testing-library/react';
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
});
