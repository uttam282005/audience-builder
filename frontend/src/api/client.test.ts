import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL, ApiError, previewAudience } from './client';

const request = {
  name: 'Readers',
  asOf: '2026-09-29T00:00:00.000Z',
  conditions: [{ eventType: 'page_view' as const, operator: 'at_least' as const, count: 2, withinDays: 7 }],
};

afterEach(() => vi.unstubAllGlobals());

describe('previewAudience', () => {
  // Verifies the request URL, method, headers, and serialized request body.
  it('sends the preview request as JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ...request, total: 0, members: [] }) });
    vi.stubGlobal('fetch', fetchMock);

    await previewAudience(request);

    expect(fetchMock).toHaveBeenCalledWith(`${API_BASE_URL}/v1/audiences/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(request),
    });
  });

  // Network failures have no HTTP response, so the client exposes status 0.
  it('reports network failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(previewAudience(request)).rejects.toMatchObject({ status: 0, code: 'network_error' });
  });

  // Keeps server validation messages and field details available to the caller.
  it('reports server errors and validation details', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: 'validation_error', message: 'Invalid input', details: [{ field: 'name', issue: 'required' }] }),
    }));
    await expect(previewAudience(request)).rejects.toMatchObject({
      status: 400,
      code: 'validation_error',
      message: 'Invalid input',
      details: [{ field: 'name', issue: 'required' }],
    } satisfies Partial<ApiError>);
  });

  // Falls back to a generic HTTP error when an error response cannot be decoded.
  it('reports an HTTP error when the server response is not JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503, statusText: 'Unavailable', json: async () => { throw new Error(); } }));
    await expect(previewAudience(request)).rejects.toMatchObject({ status: 503, code: 'http_error' });
  });
});
