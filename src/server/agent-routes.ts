import type { IncomingMessage, ServerResponse } from 'node:http';
import type { createAgentReviews } from '../application/agent-review';
import { AgentReviewError } from '../domain/agent-review';
import type { CommentStatusAction } from '../domain/comment';
import type { AgentReplyInput } from '../shared/agent-contract';
import type { Anchor, Comment } from '../shared/types';

type AgentReviews = ReturnType<typeof createAgentReviews>;
type Dependencies = {
  reviews: AgentReviews;
  registerRepo(path: string): Promise<string>;
  readBody(request: IncomingMessage): Promise<unknown>;
  send(response: ServerResponse, status: number, value: unknown): void;
};

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new AgentReviewError(400, 'Expected a JSON object');
  }
  return value as Record<string, unknown>;
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new AgentReviewError(400, `${field} is required`);
  return value;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value) || !value.every(item => typeof item === 'string' && item)) {
    throw new AgentReviewError(400, 'ids must contain comment IDs');
  }
  return value;
}

function parseAnchor(value: unknown): Anchor {
  const { path, side, startLine, endLine, code } = object(value);
  if ((side !== 'old' && side !== 'new') || typeof startLine !== 'number' || typeof endLine !== 'number'
    || !Number.isSafeInteger(startLine) || !Number.isSafeInteger(endLine) || startLine < 1 || endLine < startLine
    || !Array.isArray(code) || !code.every(line => typeof line === 'string') || code.length !== endLine - startLine + 1) {
    throw new AgentReviewError(400, 'Invalid line anchor');
  }
  return { path: requiredString(path, 'Anchor path'), side, startLine, endLine, code };
}

function parseReplies(value: unknown): AgentReplyInput[] {
  if (!Array.isArray(value)) throw new AgentReviewError(400, 'replies must be an array');
  return value.map(entry => {
    const { commentId, text } = object(entry);
    return { commentId: requiredString(commentId, 'commentId'), text: requiredString(text, 'Reply text') };
  });
}

const reviewerActions: Partial<Record<Comment['status'], CommentStatusAction>> = {
  sent: 'confirmCopy', resolved: 'resolve', open: 'reopen',
};

export function createAgentRoutes({ reviews, registerRepo, readBody, send }: Dependencies) {
  function token(request: IncomingMessage): string {
    return /^Bearer (\S+)$/.exec(request.headers.authorization ?? '')?.[1] ?? '';
  }

  return {
    async protocol(request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
      const { method } = request;
      const path = url.pathname;
      response.setHeader('cache-control', 'no-store');
      if (method === 'GET' && path === '/api/agent/health') return send(response, 200, { protocol: 1 });
      if (method === 'POST' && path === '/api/agent/reviews') {
        const { path: supplied } = object(await readBody(request));
        const repoPath = requiredString(supplied, 'Repository path');
        const repoId = await registerRepo(repoPath);
        const { agentToken, reviewerToken, reviewId } = await reviews.join(repoId, repoPath);
        const reviewUrl = new URL('/', `http://${request.headers.host}`);
        reviewUrl.search = new URLSearchParams({ repo: repoId, review: reviewId }).toString();
        reviewUrl.hash = new URLSearchParams({ reviewer: reviewerToken }).toString();
        return send(response, 201, { reviewId, url: reviewUrl.href, agentToken });
      }
      const match = /^\/api\/agent\/reviews\/([^/]+)(?:\/(send|wait|submit|close))?$/.exec(path);
      if (!match) throw new AgentReviewError(404, 'Unknown agent route');
      const [, id, action] = match;
      const bearer = token(request);
      if (method === 'GET' && !action) return send(response, 200, await reviews.inspect(id, bearer));
      if (method !== 'POST') throw new AgentReviewError(404, 'Unknown agent route');
      if (action === 'send') {
        const { ids } = object(await readBody(request));
        return send(response, 200, await reviews.send(id, bearer, stringList(ids)));
      }
      if (action === 'close') return send(response, 200, await reviews.close(id, bearer));
      if (action === 'submit') {
        const { batchId, replies } = object(await readBody(request));
        return send(response, 200, await reviews.submit(id, bearer, requiredString(batchId, 'Batch ID'), parseReplies(replies)));
      }
      if (action !== 'wait') throw new AgentReviewError(404, 'Unknown agent route');
      const lifetime = new AbortController();
      const abort = () => lifetime.abort();
      response.once('close', abort);
      try {
        const next = await reviews.wait(id, bearer, lifetime.signal);
        if (!response.destroyed) send(response, 200, next);
      } finally {
        response.off('close', abort);
      }
    },
    async review(request: IncomingMessage, response: ServerResponse, repoId: string, rest: string, id: string): Promise<void> {
      const bearer = token(request);
      await reviews.checkRepo(id, bearer, repoId);
      response.setHeader('cache-control', 'no-store');
      const { method } = request;
      if (method === 'GET' && rest === 'diff') return send(response, 200, await reviews.snapshot(id, bearer));
      if (method === 'POST' && rest === 'comments') {
        const { scope, text, path, anchor } = object(await readBody(request));
        const body = requiredString(text, 'Comment text');
        if (scope !== 'line' && scope !== 'file' && scope !== 'overall') {
          throw new AgentReviewError(400, 'Invalid comment scope');
        }
        const input = scope === 'line' ? { scope, text: body, anchor: parseAnchor(anchor) }
          : scope === 'file' ? { scope, text: body, path: requiredString(path, 'Comment path') }
          : { scope, text: body };
        return send(response, 200, await reviews.addComment(id, bearer, input));
      }
      if (method === 'POST' && rest === 'viewed') {
        const { path, hash } = object(await readBody(request));
        if (hash !== null && typeof hash !== 'string') throw new AgentReviewError(400, 'Invalid file hash');
        await reviews.setViewed(id, bearer, requiredString(path, 'File path'), hash);
        return send(response, 200, { ok: true });
      }
      if (method === 'POST' && rest === 'comments/status') {
        const { ids, status } = object(await readBody(request));
        const change = typeof status === 'string' && Object.hasOwn(reviewerActions, status)
          ? reviewerActions[status as Comment['status']] : undefined;
        if (change !== 'resolve' && change !== 'reopen') {
          throw new AgentReviewError(400, 'Send agent feedback through the batch endpoint');
        }
        await reviews.changeComments(id, bearer, stringList(ids), { type: change });
        return send(response, 200, { ok: true });
      }
      const comment = /^comments\/([^/]+)$/.exec(rest)?.[1];
      if (comment && method === 'PATCH') {
        const { text } = object(await readBody(request));
        const [updated] = await reviews.changeComments(id, bearer, [comment], { type: 'edit', text: requiredString(text, 'Comment text') });
        return send(response, 200, updated);
      }
      if (comment && method === 'DELETE') {
        await reviews.changeComments(id, bearer, [comment], { type: 'delete' });
        return send(response, 200, { ok: true });
      }
      throw new AgentReviewError(404, 'Unknown review route');
    },
  };
}
