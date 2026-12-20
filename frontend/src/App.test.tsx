import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { previewAudience } from './api/client';

vi.mock('./api/client', () => ({
  ApiError: class ApiError extends Error {},
  previewAudience: vi.fn(),
}));

describe('App retry', () => {
  beforeEach(() => vi.clearAllMocks());

  // Confirms retry repeats the failed preview payload and then displays its result.
  it('retries the last submitted request', async () => {
    vi.mocked(previewAudience)
      .mockRejectedValueOnce(new Error('Temporary failure'))
      .mockResolvedValueOnce({ name: 'Viewed but not purchased', asOf: '2026-09-29T00:00:00.000Z', total: 0, members: [] });
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'Preview audience' }));
    await screen.findByRole('alert');
    const submittedRequest = vi.mocked(previewAudience).mock.calls[0][0];
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => expect(previewAudience).toHaveBeenCalledTimes(2));
    expect(vi.mocked(previewAudience).mock.calls[1][0]).toEqual(submittedRequest);
    expect(screen.getByText(/No users match this definition/)).toBeInTheDocument();
  });
});
