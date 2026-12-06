import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MigrationScreen } from '@/features/migration/MigrationScreen';
import type { LegacyReadResult } from '@/features/migration/legacy-source';
import type { MigrationPlan } from '@/features/migration/migrate';

const legacyPayload = [
  {
    color: 'green',
    id: 0,
    content: JSON.stringify({
      blocks: [{ key: 'a', text: 'hello diary', type: 'unstyled', depth: 0 }],
      entityMap: {},
    }),
    created: 'Mon Dec 07 2026 00:20:04 GMT+0300 (Moscow Standard Time)',
    title: 'Первая запись',
  },
];

function makeSource(raw = JSON.stringify(legacyPayload)): LegacyReadResult {
  return { status: 'ok', raw, entries: legacyPayload, issues: [] };
}

const noop = (): void => {
  /* пусто */
};

describe('MigrationScreen', () => {
  it('показывает отчёт dry-run и предпросмотр «было/стало»', () => {
    render(
      <MigrationScreen
        existingKeys={new Set()}
        initial={makeSource()}
        foreignOrigin={false}
        onApply={() => Promise.resolve()}
        onRollback={() => Promise.resolve()}
        onClose={noop}
      />,
    );

    expect(screen.getByText(/к переносу:/)).toBeVisible();
    expect(screen.getByText('Первая запись')).toBeVisible();
    expect(screen.getByText(/было:/)).toBeVisible();
    expect(screen.getByText(/стало:/)).toBeVisible();
  });

  it('передаёт план в onApply по кнопке «Перенести»', async () => {
    const user = userEvent.setup();
    const applied: MigrationPlan[] = [];
    const onApply = (plan: MigrationPlan): Promise<void> => {
      applied.push(plan);
      return Promise.resolve();
    };

    render(
      <MigrationScreen
        existingKeys={new Set()}
        initial={makeSource()}
        foreignOrigin={false}
        onApply={onApply}
        onRollback={() => Promise.resolve()}
        onClose={noop}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Перенести 1' }));

    expect(applied).toHaveLength(1);
    expect(applied[0]?.report.ready).toBe(1);
  });

  it('вызывает откат и показывает подтверждение', async () => {
    const user = userEvent.setup();
    const onRollback = vi.fn(() => Promise.resolve());

    render(
      <MigrationScreen
        existingKeys={new Set()}
        initial={makeSource()}
        foreignOrigin={false}
        onApply={() => Promise.resolve()}
        onRollback={onRollback}
        onClose={noop}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Откатить миграцию' }));

    expect(onRollback).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Перенесённые записи удалены/)).toBeVisible();
  });

  it('импорт: битый JSON показывает проблемы и не даёт переносить', async () => {
    const user = userEvent.setup();

    render(
      <MigrationScreen
        existingKeys={new Set()}
        initial={null}
        foreignOrigin
        onApply={() => Promise.resolve()}
        onRollback={() => Promise.resolve()}
        onClose={noop}
      />,
    );

    expect(screen.getByText(/Вы открыли дневник по другому адресу/)).toBeVisible();

    await user.click(screen.getByRole('textbox', { name: /JSON из localStorage/ }));
    await user.paste('{oops');
    await user.click(screen.getByRole('button', { name: 'Проверить и показать отчёт' }));

    expect(await screen.findByText(/JSON не разбирается/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /Перенести/ })).toBeNull();
  });

  it('импорт: валидный JSON из буфера открывает отчёт', async () => {
    const user = userEvent.setup();

    render(
      <MigrationScreen
        existingKeys={new Set()}
        initial={null}
        foreignOrigin={false}
        onApply={() => Promise.resolve()}
        onRollback={() => Promise.resolve()}
        onClose={noop}
      />,
    );

    await user.click(screen.getByRole('textbox', { name: /JSON из localStorage/ }));
    await user.paste(JSON.stringify(legacyPayload));
    await user.click(screen.getByRole('button', { name: 'Проверить и показать отчёт' }));

    expect(await screen.findByRole('button', { name: 'Перенести 1' })).toBeVisible();
  });

  it('не предлагает перенос, если всё уже перенесено', () => {
    render(
      <MigrationScreen
        existingKeys={new Set(['0|Mon Dec 07 2026 00:20:04 GMT+0300 (Moscow Standard Time)'])}
        initial={makeSource()}
        foreignOrigin={false}
        onApply={() => Promise.resolve()}
        onRollback={() => Promise.resolve()}
        onClose={noop}
      />,
    );

    expect(screen.getByRole('button', { name: 'Нечего переносить' })).toBeDisabled();
  });
});
