import type { AgentReview } from '../shared/agent-contract';
import type { Comment } from '../shared/types';
import type { DiffResponse, NewComment, Query } from './api';
import { liveClient, type SessionClient } from './session';

/** A reviewer capability is kept in memory and sent only in authorization headers. */
export function createAgentClient(reviewId: string, token: string) {
  const review = encodeURIComponent(reviewId);
  const root = `/api/agent/reviews/${review}`;
  async function request<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
    const response = await fetch(url, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const value: unknown = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = value && typeof value === 'object' && 'error' in value ? (value as { error?: unknown }).error : undefined;
      throw new Error(typeof error === 'string' ? error : response.statusText);
    }
    return value as T;
  }
  const path = (repo: string, resource: string, q: Query) =>
    `/api/repos/${encodeURIComponent(repo)}/${resource}?mode=${q.mode}${q.base ? `&base=${encodeURIComponent(q.base)}` : ''}&review=${review}`;
  const client: SessionClient = {
    ...liveClient,
    diff: (repo, q) => request<DiffResponse>(path(repo, 'diff', q)),
    addComment: (repo, q, comment: NewComment) => request<Comment>(path(repo, 'comments', q), 'POST', comment),
    editComment: (repo, q, id, text) => request<Comment | null>(path(repo, `comments/${encodeURIComponent(id)}`, q), 'PATCH', { text }),
    deleteComment: (repo, q, id) => request<{ ok: true }>(path(repo, `comments/${encodeURIComponent(id)}`, q), 'DELETE'),
    changeCommentStatus: (repo, q, ids, action) => {
      if (action === 'confirmCopy') return Promise.reject(new Error('Send feedback to the agent instead.'));
      return request<{ ok: true }>(path(repo, 'comments/status', q), 'POST', { ids, status: action === 'resolve' ? 'resolved' : 'open' });
    },
    setViewed: (repo, q, file, hash) => request<{ ok: true }>(path(repo, 'viewed', q), 'POST', { path: file, hash }),
    subscribe: (repo, onChange) => {
      const stop = liveClient.subscribe(repo, onChange);
      // Agent replies can arrive without a Git event.
      const timer = setInterval(onChange, 2000);
      return () => { clearInterval(timer); stop(); };
    },
  };
  return {
    client,
    inspect: () => request<AgentReview>(root),
    send: (ids: string[]) => request<{ batchId: string; revisionId: string }>(`${root}/send`, 'POST', { ids }),
    close: () => request<{ closed: true }>(`${root}/close`, 'POST', {}),
  };
}
export type AgentClient = ReturnType<typeof createAgentClient>;
