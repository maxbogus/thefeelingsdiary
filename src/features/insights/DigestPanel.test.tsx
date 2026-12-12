import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { emptyDoc, type Entry, type Mood } from '@/entities/entry/schema';
import { DigestPanel } from '@/features/insights/DigestPanel';

function makeEntry(id: string, createdAt: string, mood: Mood | null, text: string): Entry {
  return { id, createdAt, updatedAt: createdAt, title: id, mood, doc: emptyDoc(), text };
}

const localIso = (day: number): string => new Date(2026, 11, day, 12, 0, 0).toISOString();
const NOW = new Date(2026, 11, 7, 18, 0, 0);

describe('DigestPanel (TFD-2.8)', () => {
  it('пустой период показывает пустое состояние', () => {
    render(<DigestPanel entries={[]} now={NOW} />);

    expect(screen.getByText('За последние 30 дней записей нет.')).toBeInTheDocument();
  });

  it('показывает распределение настроений и серию подряд', () => {
    const entries = [
      makeEntry('a', localIso(7), 'good', 'радость'),
      makeEntry('b', localIso(6), 'good', 'счастье'),
      makeEntry('c', localIso(5), 'terrible', 'грустно'),
    ];

    render(<DigestPanel entries={entries} now={NOW} />);

    expect(screen.getByText('Записано за 7 дней: 3 · серия 3 дн. подряд')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Хорошо/ })).toHaveTextContent('2');
    expect(screen.getByRole('row', { name: /Плохо/ })).toHaveTextContent('1');
  });

  it('показывает тренд и частые темы', () => {
    const entries = [
      makeEntry('a', localIso(6), 'good', 'радость счастье'),
      makeEntry('b', localIso(5), 'good', 'радость счастье'),
    ];

    render(<DigestPanel entries={entries} now={NOW} />);

    expect(screen.getByText(/настроение ровное|настроение растёт/)).toBeInTheDocument();
    expect(screen.getByText(/Частые темы:/)).toBeInTheDocument();
  });
});
