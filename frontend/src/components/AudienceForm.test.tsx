import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AudienceForm } from './AudienceForm';

const asOf = '2026-09-29T00:00:00.000Z';

function renderForm(timestamp = asOf) {
  const onSubmit = vi.fn();
  const onAsOfChange = vi.fn();
  render(<AudienceForm asOf={timestamp} onAsOfChange={onAsOfChange} onSubmit={onSubmit} isLoading={false} />);
  return { onSubmit, onAsOfChange };
}

describe('AudienceForm', () => {
  // Checks that valid form values are normalized into the preview request payload.
  it('submits a trimmed name, timestamp, and condition payload', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();
    await user.clear(screen.getByLabelText('Audience name'));
    await user.type(screen.getByLabelText('Audience name'), '  Engaged users  ');
    await user.click(screen.getByRole('button', { name: 'Preview audience' }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Engaged users',
      asOf,
      conditions: [
        { eventType: 'product_view', operator: 'at_least', count: 2, withinDays: 7 },
        { eventType: 'purchase', operator: 'exactly', count: 0, withinDays: 7 },
      ],
    });
  });

  // Each invalid input must be announced accessibly and stop the submit callback.
  it.each([
    ['name', (user: ReturnType<typeof userEvent.setup>) => user.clear(screen.getByLabelText('Audience name'))],
    ['timestamp', (_user: ReturnType<typeof userEvent.setup>) => undefined],
    ['count', (user: ReturnType<typeof userEvent.setup>) => user.clear(document.getElementById('field-count_c_1') as HTMLInputElement)],
    ['time window', (user: ReturnType<typeof userEvent.setup>) => user.clear(document.getElementById('field-window_c_1') as HTMLInputElement)],
  ])('blocks submission and announces invalid %s', async (kind, edit) => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm(kind === 'timestamp' ? 'not-a-date' : asOf);
    if (kind !== 'timestamp') edit(user);
    await user.click(screen.getByRole('button', { name: 'Preview audience' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
