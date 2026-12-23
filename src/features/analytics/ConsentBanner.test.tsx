import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConsentBanner } from '@/features/analytics/ConsentBanner';

describe('ConsentBanner', () => {
  it('сообщает о согласии и отказе наверх', async () => {
    const user = userEvent.setup();
    const onAccept = vi.fn();
    const onDecline = vi.fn();
    render(<ConsentBanner onAccept={onAccept} onDecline={onDecline} />);

    expect(screen.getByRole('region', { name: 'Согласие на статистику' })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Разрешить' }));
    expect(onAccept).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Спасибо, без статистики' }));
    expect(onDecline).toHaveBeenCalledTimes(1);
  });
});
