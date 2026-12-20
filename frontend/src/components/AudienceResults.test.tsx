import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AudienceResults } from './AudienceResults';
import { PreviewResponse } from '../types/audience';

const response: PreviewResponse = {
  name: 'Readers',
  asOf: '2026-09-29T00:00:00.000Z',
  total: 1,
  members: [{ anonymousId: 'anon-1', evidence: [{ eventType: 'page_view', observedCount: 3 }] }],
};

describe('AudienceResults', () => {
  // Shows each returned member and the evidence that matched the condition.
  it('renders matching members and their evidence', () => {
    render(<AudienceResults result={response} error={null} lastConditions={[{ eventType: 'page_view', operator: 'at_least', count: 2, withinDays: 7 }]} onRetry={vi.fn()} isLoading={false} />);
    expect(screen.getByText('anon-1')).toBeInTheDocument();
    expect(screen.getByText(/page_view/)).toHaveTextContent('3 observed (at least 2 in 7 days)');
  });

  // Gives users a clear state when a successful preview has no matching members.
  it('renders the empty result state', () => {
    render(<AudienceResults result={{ ...response, total: 0, members: [] }} error={null} onRetry={vi.fn()} isLoading={false} />);
    expect(screen.getByText(/No users match this definition/)).toBeInTheDocument();
  });

  // Announces request failures and wires the retry button to its callback.
  it('renders request errors and calls retry', () => {
    const onRetry = vi.fn();
    render(<AudienceResults result={null} error={{ message: 'Network unavailable' }} onRetry={onRetry} isLoading={false} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Network unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
