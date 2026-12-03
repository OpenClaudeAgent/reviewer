import { afterEach, expect, it, vi } from 'vitest';
import { createAgentClient } from '../../src/web/agent-client';
afterEach(() => vi.unstubAllGlobals());
it('isolates reviewer mutations with the review id and bearer token', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
  vi.stubGlobal('fetch', fetch);
  const agent = createAgentClient('review-1', 'secret');
  await agent.client.addComment('repo', { mode: 'uncommitted' }, { scope: 'overall', text: 'Please change' });
  expect(fetch).toHaveBeenCalledWith('/api/repos/repo/comments?mode=uncommitted&review=review-1', expect.objectContaining({ method: 'POST', headers: expect.objectContaining({ authorization: 'Bearer secret' }) }));
  await agent.send(['comment-1']);
  expect(fetch).toHaveBeenLastCalledWith('/api/agent/reviews/review-1/send', expect.objectContaining({ method: 'POST', body: JSON.stringify({ ids: ['comment-1'] }) }));
});
it('surfaces server errors without sending a classic mutation', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, statusText: 'Conflict', json: async () => ({ error: 'Batch pending' }) }));
  const agent = createAgentClient('review-2', 'token');
  await expect(agent.send(['x'])).rejects.toThrow('Batch pending');
});
