import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '@/app/App';

describe('App', () => {
  it('renders the single-screen shell with the three phases', () => {
    render(<App />);

    expect(screen.getByRole('heading', { level: 1, name: 'The Feelings Diary' })).toBeVisible();
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(screen.getByText('Фаза 2 — ML на устройстве')).toBeVisible();
  });
});
