import { afterEach, expect, it, vi } from 'vitest';
import { api } from '../../src/web/api';

afterEach(() => vi.unstubAllGlobals());

it('sends only the copied comment IDs to the selected comparison', async () => {
  const fetch = vi.fn(async () => Response.json({ ok: true }));
  vi.stubGlobal('fetch', fetch);
  await expect(api.changeCommentStatus('repo', { mode: 'branch', base: 'feature/a+b' }, ['a', 'b'], 'confirmCopy'))
    .resolves.toEqual({ ok: true });
  expect(fetch).toHaveBeenCalledWith('/api/repos/repo/comments/status?mode=branch&base=feature%2Fa%2Bb', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ids: ['a', 'b'], status: 'sent' }),
  });
});
