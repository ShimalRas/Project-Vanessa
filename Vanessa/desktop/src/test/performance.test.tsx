import { describe, it, expect, vi } from 'vitest';
import { Api } from '../api';
describe('machine status request coalescing', () => {
  it('coalesces status reads but never stores private conversation responses', async () => {
    const fetch = vi
      .fn()
      .mockImplementation(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    const api = new Api('local-test-token');
    await Promise.all([api.get('/health'), api.get('/health')]);
    expect(fetch).toHaveBeenCalledTimes(1);
    await Promise.all([api.get('/conversations'), api.get('/conversations')]);
    expect(fetch).toHaveBeenCalledTimes(3);
    vi.unstubAllGlobals();
  });
  it('invalidates status reads after model/profile mutations', async () => {
    const fetch = vi
      .fn()
      .mockImplementation(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    const api = new Api('local-test-token');
    await api.get('/hub/performance');
    await api.send('/hub/performance/preferences', 'PUT', {
      profile: 'balanced',
      keep_alive_seconds: 300,
    });
    await api.get('/hub/performance');
    expect(fetch).toHaveBeenCalledTimes(3);
    vi.unstubAllGlobals();
  });
});
