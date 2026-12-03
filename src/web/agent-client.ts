import type { AgentReview } from '../shared/agent-contract';
import { isAgentClosed, isAgentPublication, isAgentReview } from '../shared/agent-value';
import type { NewComment, Query } from '../shared/review-contract';
import { isComment } from '../shared/review-value';
import { call } from './api';
import { isAck, isDiff, isEdited } from './review-response';
import { liveClient, type SessionClient } from './session';

/** A reviewer capability is kept in memory and sent only in authorization headers. */
export function createAgentClient(reviewId: string, token: string) {
  const review = encodeURIComponent(reviewId);
  const root = `/api/agent/reviews/${review}`;
  function request<T>(url: string, valid: (body: unknown) => body is T, method = 'GET', body?: unknown) {
    return call(url, valid, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }
  const path = (repo: string, resource: string, q: Query) =>
    `/api/repos/${encodeURIComponent(repo)}/${resource}?mode=${q.mode}${q.base ? `&base=${encodeURIComponent(q.base)}` : ''}&review=${review}`;
  const client: SessionClient = {
    ...liveClient,
    diff: (repo, q) => request(path(repo, 'diff', q), isDiff),
    addComment: (repo, q, comment: NewComment) => request(path(repo, 'comments', q), isComment, 'POST', comment),
    editComment: (repo, q, id, text) => request(path(repo, `comments/${encodeURIComponent(id)}`, q), isEdited, 'PATCH', { text }),
    deleteComment: (repo, q, id) => request(path(repo, `comments/${encodeURIComponent(id)}`, q), isAck, 'DELETE'),
    changeCommentStatus: (repo, q, ids, action) => {
      if (action === 'confirmCopy') return Promise.reject(new Error('Send feedback to the agent instead.'));
      return request(path(repo, 'comments/status', q), isAck, 'POST', { ids, status: action === 'resolve' ? 'resolved' : 'open' });
    },
    setViewed: (repo, q, file, hash) => request(path(repo, 'viewed', q), isAck, 'POST', { path: file, hash }),
    subscribe: (repo, onChange) => {
      const stop = liveClient.subscribe(repo, onChange);
      // Agent replies can arrive without a Git event.
      const timer = setInterval(onChange, 2000);
      return () => { clearInterval(timer); stop(); };
    },
  };
  return {
    client,
    inspect: () => request(root, (value): value is AgentReview => isAgentReview(value) && value.id === reviewId),
    send: (ids: string[]) => request(`${root}/send`, isAgentPublication, 'POST', { ids }),
    close: () => request(`${root}/close`, isAgentClosed, 'POST', {}),
  };
}
export type AgentClient = ReturnType<typeof createAgentClient>;
