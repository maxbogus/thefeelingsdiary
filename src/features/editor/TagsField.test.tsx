import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { TagWithUsage } from '@/entities/tag/usage';
import { TagsField } from '@/features/editor/TagsField';

const tag = (overrides: Partial<TagWithUsage> = {}): TagWithUsage => ({
  key: 'аня',
  display: 'Аня',
  group: null,
  kind: null,
  createdAt: 1,
  useCount: 0,
  lastUsedAt: 0,
  ...overrides,
});

describe('TagsField', () => {
  it('коммитит тег по Enter: нормализует ключ и отдаёт тег в словарь', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onEnsureTag = vi.fn();
    render(<TagsField value={[]} tags={[]} onChange={onChange} onEnsureTag={onEnsureTag} />);

    await user.type(screen.getByLabelText('Теги'), 'Маша{Enter}');

    expect(onEnsureTag).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'маша', display: 'Маша', kind: null }),
    );
    expect(onChange).toHaveBeenCalledWith(['маша']);
  });

  it('префикс «#» задаёт kind person и стрипается из display', async () => {
    const user = userEvent.setup();
    const onEnsureTag = vi.fn();
    render(<TagsField value={[]} tags={[]} onChange={vi.fn()} onEnsureTag={onEnsureTag} />);

    await user.type(screen.getByLabelText('Теги'), '#Маша,');

    expect(onEnsureTag).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'маша', display: 'Маша', kind: 'person' }),
    );
  });

  it('показывает чип с display из словаря и удаляет по ×', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<TagsField value={['аня']} tags={[tag()]} onChange={onChange} />);

    expect(screen.getByText('Аня')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Убрать Аня' }));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('Backspace на пустом инпуте удаляет последний тег', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<TagsField value={['аня', 'работа']} tags={[]} onChange={onChange} />);

    await user.type(screen.getByLabelText('Теги'), '{Backspace}');
    expect(onChange).toHaveBeenCalledWith(['аня']);
  });

  it('не дублирует уже добавленный тег', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<TagsField value={['маша']} tags={[]} onChange={onChange} />);

    await user.type(screen.getByLabelText('Теги'), 'МАША{Enter}');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('показывает подсказки из истории по мере ввода', async () => {
    const user = userEvent.setup();
    render(
      <TagsField value={[]} tags={[tag({ key: 'маша', display: 'Маша' })]} onChange={vi.fn()} />,
    );

    await user.type(screen.getByLabelText('Теги'), 'Маш');

    expect(await screen.findByRole('option', { name: 'Маша' })).toBeVisible();
  });

  it('Enter выбирает подсказку, а не сырой ввод', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <TagsField value={[]} tags={[tag({ key: 'маша', display: 'Маша' })]} onChange={onChange} />,
    );

    await user.type(screen.getByLabelText('Теги'), 'Маш');
    await user.keyboard('{Enter}');

    expect(onChange).toHaveBeenCalledWith(['маша']);
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('↑↓ меняют активную подсказку', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const tags = [
      tag({ key: 'маша', display: 'Маша', useCount: 2 }),
      tag({ key: 'максим', display: 'Максим', useCount: 1 }),
    ];
    render(<TagsField value={[]} tags={tags} onChange={onChange} />);

    await user.type(screen.getByLabelText('Теги'), 'Ма');
    // активна первая (Маша), ↓ → вторая (Максим), Enter выбирает Максима.
    await user.keyboard('{ArrowDown}{Enter}');

    expect(onChange).toHaveBeenCalledWith(['максим']);
  });

  it('Escape скрывает подсказки, не сбрасывая ввод', async () => {
    const user = userEvent.setup();
    render(
      <TagsField value={[]} tags={[tag({ key: 'маша', display: 'Маша' })]} onChange={vi.fn()} />,
    );

    const input = screen.getByLabelText('Теги');
    await user.type(input, 'Маш');
    expect(await screen.findByRole('option', { name: 'Маша' })).toBeVisible();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    expect(input).toHaveValue('Маш');
  });

  it('клик по подсказке добавляет тег', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <TagsField value={[]} tags={[tag({ key: 'маша', display: 'Маша' })]} onChange={onChange} />,
    );

    await user.type(screen.getByLabelText('Теги'), 'Маш');
    await user.click(await screen.findByRole('option', { name: 'Маша' }));

    expect(onChange).toHaveBeenCalledWith(['маша']);
  });

  it('рисует ghost-чипс «новый» и подтверждает по клику', async () => {
    const user = userEvent.setup();
    const onConfirmGhost = vi.fn();
    const ghosts = [
      {
        raw: 'Маша',
        key: 'маша',
        display: 'Маша',
        kind: 'person' as const,
        isNew: true,
        start: 0,
        end: 4,
      },
    ];
    render(
      <TagsField
        value={[]}
        tags={[]}
        onChange={vi.fn()}
        ghosts={ghosts}
        onConfirmGhost={onConfirmGhost}
      />,
    );

    expect(screen.getByText('новый')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Добавить тег Маша' }));
    expect(onConfirmGhost).toHaveBeenCalledWith(expect.objectContaining({ key: 'маша' }));
  });

  it('помечает известный ghost «→ канон» и отклоняет по ×', async () => {
    const user = userEvent.setup();
    const onRejectGhost = vi.fn();
    const ghosts = [
      {
        raw: 'маша',
        key: 'маша',
        display: 'Маша',
        kind: 'person' as const,
        isNew: false,
        start: 0,
        end: 4,
      },
    ];
    render(
      <TagsField
        value={[]}
        tags={[]}
        onChange={vi.fn()}
        ghosts={ghosts}
        onRejectGhost={onRejectGhost}
      />,
    );

    expect(screen.getByText('→ канон')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Скрыть подсказку Маша' }));
    expect(onRejectGhost).toHaveBeenCalledWith(expect.objectContaining({ key: 'маша' }));
  });

  it('resolveKey резолвит алиас при ручном вводе (Фаза 5)', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const resolveKey = (key: string): string => (key === 'маша' ? 'мария' : key);
    render(<TagsField value={[]} tags={[]} onChange={onChange} resolveKey={resolveKey} />);

    await user.type(screen.getByLabelText('Теги'), 'Маша,');
    expect(onChange).toHaveBeenCalledWith(['мария']);
  });

  it('onFirstFocus зовётся один раз при фокусе на поле (Фаза 6)', async () => {
    const user = userEvent.setup();
    const onFirstFocus = vi.fn();
    render(<TagsField value={[]} tags={[]} onChange={vi.fn()} onFirstFocus={onFirstFocus} />);

    const input = screen.getByLabelText('Теги');
    await user.click(input);
    expect(onFirstFocus).toHaveBeenCalledTimes(1);

    await user.tab();
    await user.click(input);
    expect(onFirstFocus).toHaveBeenCalledTimes(1);
  });
});
