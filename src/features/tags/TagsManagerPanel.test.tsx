import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Tag } from '@/entities/tag/schema';
import { TagsManagerPanel } from '@/features/tags/TagsManagerPanel';

function tag(overrides: Partial<Tag> = {}): Tag {
  return {
    key: 'маша',
    display: 'Маша',
    group: null,
    kind: 'person',
    createdAt: 1,
    ...overrides,
  };
}

describe('TagsManagerPanel (Фаза 5)', () => {
  it('редактирует группу тега по blur', async () => {
    const user = userEvent.setup();
    const onSetGroup = vi.fn();
    render(<TagsManagerPanel tags={[tag()]} onSetGroup={onSetGroup} onMerge={vi.fn()} />);

    const input = screen.getByLabelText('Группа для Маша');
    await user.type(input, 'друзья');
    await user.tab();

    expect(onSetGroup).toHaveBeenCalledWith('маша', 'друзья');
  });

  it('объединяет выбранные теги по кнопке', async () => {
    const user = userEvent.setup();
    const onMerge = vi.fn();
    render(
      <TagsManagerPanel
        tags={[tag(), tag({ key: 'мария', display: 'Мария' })]}
        onSetGroup={vi.fn()}
        onMerge={onMerge}
      />,
    );

    await user.selectOptions(screen.getByLabelText('Объединить тег'), 'маша');
    await user.selectOptions(screen.getByLabelText('В тег'), 'мария');
    await user.click(screen.getByRole('button', { name: 'Объединить' }));

    expect(onMerge).toHaveBeenCalledWith('маша', 'мария');
  });

  it('без тегов показывает пустое состояние', () => {
    render(<TagsManagerPanel tags={[]} onSetGroup={vi.fn()} onMerge={vi.fn()} />);
    expect(screen.getByText(/Тегов пока нет/)).toBeVisible();
  });
});
