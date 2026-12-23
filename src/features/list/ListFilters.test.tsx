import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EMPTY_FILTER } from '@/entities/entry/filter';
import type { Tag } from '@/entities/tag/schema';
import { ListFilters } from '@/features/list/ListFilters';

function renderFilters(overrides: Partial<Parameters<typeof ListFilters>[0]> = {}): void {
  render(
    <ListFilters
      filter={overrides.filter ?? EMPTY_FILTER}
      onChange={overrides.onChange ?? (() => undefined)}
      shown={overrides.shown ?? 0}
      total={overrides.total ?? 0}
      tags={overrides.tags ?? []}
    />,
  );
}

describe('ListFilters', () => {
  it('показывает чипы настроения и период', () => {
    renderFilters();

    expect(screen.getByRole('group', { name: 'Фильтр по настроению' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Фильтр: Хорошо' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('button', { name: 'Фильтр: Без настроения' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Период' })).toHaveValue('all');
  });

  it('включает настроение в фильтр по клику (TFD-1.31)', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderFilters({ onChange });

    await user.click(screen.getByRole('button', { name: /Плохо/ }));

    expect(onChange).toHaveBeenCalledWith({ moods: ['terrible'], period: 'all' });
  });

  it('снимает уже выбранное настроение', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderFilters({ filter: { moods: ['good'], period: 'all' }, onChange });

    await user.click(screen.getByRole('button', { name: /Хорошо/ }));

    expect(onChange).toHaveBeenCalledWith({ moods: [], period: 'all' });
  });

  it('сохраняет уже выбранные настроения при добавлении нового', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderFilters({ filter: { moods: ['good'], period: 'all' }, onChange });

    await user.click(screen.getByRole('button', { name: /Плохо/ }));

    expect(onChange).toHaveBeenCalledWith({ moods: ['good', 'terrible'], period: 'all' });
  });

  it('меняет период, не теряя настроения', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderFilters({ filter: { moods: ['normal'], period: 'all' }, onChange });

    await user.selectOptions(screen.getByRole('combobox', { name: 'Период' }), 'month');

    expect(onChange).toHaveBeenCalledWith({ moods: ['normal'], period: 'month' });
  });

  it('«Сбросить» показывается только у активного фильтра и возвращает EMPTY_FILTER', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderFilters({ filter: { moods: [], period: 'year' }, onChange });

    await user.click(screen.getByRole('button', { name: 'Сбросить' }));

    expect(onChange).toHaveBeenCalledWith(EMPTY_FILTER);
  });

  it('не показывает «Сбросить» на пустом фильтре', () => {
    renderFilters();

    expect(screen.queryByRole('button', { name: 'Сбросить' })).toBeNull();
  });

  it('печатает счётчик окна и общий счётчик', () => {
    renderFilters({ shown: 50, total: 137 });

    expect(screen.getByText('Показано 50 из 137')).toBeVisible();
  });

  it('по умолчанию свёрнут и раскрывается по «Фильтры» (TFD-2.16)', async () => {
    const user = userEvent.setup();
    renderFilters();

    const toggle = screen.getByRole('button', { name: /Фильтры/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await user.click(toggle);

    expect(screen.getByRole('button', { name: /Фильтры/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('помечает активный фильтр бейджем «фильтр»', () => {
    renderFilters({ filter: { moods: ['good'], period: 'all' } });

    expect(screen.getByText('фильтр')).toBeVisible();
  });

  it('показывает чипы тегов из словаря и включает тег в фильтр (ADR-008)', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const tags: Tag[] = [
      { key: 'маша', display: 'Маша', group: null, kind: 'person', createdAt: 1 },
      { key: 'работа', display: 'работа', group: null, kind: null, createdAt: 1 },
    ];
    renderFilters({ tags, onChange });

    const chip = screen.getByRole('button', { name: 'Фильтр по тегу: Маша' });
    expect(chip).toHaveAttribute('aria-pressed', 'false');

    await user.click(chip);

    expect(onChange).toHaveBeenCalledWith({ moods: [], period: 'all', tags: ['маша'] });
  });

  it('снимает выбранный тег', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const tags: Tag[] = [
      { key: 'маша', display: 'Маша', group: null, kind: 'person', createdAt: 1 },
    ];
    renderFilters({ filter: { moods: [], period: 'all', tags: ['маша'] }, tags, onChange });

    await user.click(screen.getByRole('button', { name: 'Фильтр по тегу: Маша' }));

    expect(onChange).toHaveBeenCalledWith({ moods: [], period: 'all', tags: [] });
  });
});
