import { afterEach, describe, expect, it, vi } from 'vitest';
import { Api, API_URL, parseEvent } from '../api';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('Local API transport', () => {
  it('uses only the fixed loopback endpoint and bearer headers', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetcher);
    await new Api('test-token').get('/health');
    expect(fetcher.mock.calls[0][0]).toBe(API_URL + '/health');
    expect(fetcher.mock.calls[0][0]).not.toContain('test-token');
    expect(fetcher.mock.calls[0][1]).toMatchObject({
      credentials: 'omit',
      redirect: 'error',
      headers: { Authorization: 'Bearer test-token' },
    });
    await expect(new Api('test').get('//evil.example')).rejects.toThrow('Invalid local API path');
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it('reports structured errors and never automatically resubmits a failed action', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ error: { message: 'Approval expired.' } }), { status: 409 }),
      );
    vi.stubGlobal('fetch', fetcher);
    await expect(
      new Api('test').send('/runs/fixture/approvals/fixture', 'POST', { approve: true }),
    ).rejects.toThrow('Approval expired.');
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it('parses numbered SSE events and split UTF-8 chunks', async () => {
    expect(parseEvent(': heartbeat')).toBeNull();
    const bytes = new TextEncoder().encode(
      'id: 4\nevent: delta\ndata: {"text":"darling ♡"}\n\nid: 5\nevent: completed\ndata: {"result":{}}\n\n',
    );
    const body = new ReadableStream({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7));
        controller.close();
      },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body)));
    const listener = vi.fn();
    await new Api('test').events('fixture', 3, listener, new AbortController().signal);
    expect(listener.mock.calls[0][0]).toEqual({
      id: 4,
      event: 'delta',
      data: { text: 'darling ♡' },
    });
    expect(listener.mock.calls[1][0].event).toBe('completed');
  });
});

it.each([
  'https://cloud.invalid',
  'http://user:password@127.0.0.1:8765',
  'http://127.0.0.1:8765/private',
])('rejects unsafe build-time API endpoint %s before transport', async (endpoint) => {
  vi.stubEnv('VITE_VANESSA_API_URL', endpoint);
  vi.resetModules();
  await expect(import('../api')).rejects.toThrow('HTTP loopback');
});
