import type { Batch, ReviewSession, Revision } from '../domain/agent-review';
import type { AgentReply, AgentReplyInput } from '../shared/agent-contract';
import { isNonemptyString, isRecord } from '../shared/review-value';
import { isComment } from '../shared/review-value';

const isId = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
const isDigest = (value: unknown) => typeof value === 'string' && /^[a-f\d]{64}$/.test(value);

function isRevision(value: unknown): value is Revision {
  return isRecord(value) && isId(value.id) && isNonemptyString(value.branch)
    && typeof value.capturedAt === 'string' && Number.isFinite(Date.parse(value.capturedAt))
    && typeof value.patch === 'string';
}
function isReplyInput(value: unknown): value is AgentReplyInput {
  return isRecord(value) && isId(value.commentId) && isNonemptyString(value.text);
}
function isReply(value: unknown): value is AgentReply {
  return isRecord(value) && isId(value.id)
    && isId(value.batchId) && isId(value.revisionId) && value.author === 'agent' && isReplyInput(value);
}
function isVersionMap(value: unknown): value is Record<string, number> {
  return isRecord(value) && Object.entries(value).every(([key, version]) => isId(key)
    && typeof version === 'number' && Number.isSafeInteger(version) && version > 0);
}
function isBatch(value: unknown): value is Batch {
  if (!isRecord(value) || !isId(value.id) || !isId(value.revisionId) || typeof value.delivered !== 'boolean'
    || !isVersionMap(value.versions) || !Array.isArray(value.comments) || !value.comments.every(isComment)) return false;
  const { submission } = value;
  return submission === undefined || (isRecord(submission) && isId(submission.revisionId)
    && Array.isArray(submission.replies) && submission.replies.every(isReplyInput));
}

export class AgentStorageError extends Error {}

export function decodeAgentReview(raw: string, id: string): ReviewSession {
  function invalid(): never {
    throw new AgentStorageError('Saved agent review has an invalid format. The original file was preserved.');
  }
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return invalid();
  }
  if (!isRecord(value) || value.id !== id || !isId(id)) return invalid();
  if (value.version !== 1) {
    throw new AgentStorageError('Saved agent review uses an unsupported version. The original file was preserved.');
  }
  const { version: _version, repoId, repoPath, agentDigest, reviewerDigest, closed, comments, versions, viewed, revisions, batches, replies } = value;
  if (!isNonemptyString(repoId) || !isNonemptyString(repoPath) || !isDigest(agentDigest) || !isDigest(reviewerDigest)
    || typeof closed !== 'boolean' || !Array.isArray(comments) || !comments.every(isComment)
    || !isVersionMap(versions) || !isRecord(viewed) || !Object.values(viewed).every(isNonemptyString)
    || !Array.isArray(revisions) || !revisions.length || !revisions.every(isRevision)
    || !Array.isArray(batches) || !batches.every(isBatch) || !Array.isArray(replies) || !replies.every(isReply)) return invalid();
  const revisionIds = new Set(revisions.map(revision => revision.id));
  const batchIds = new Set(batches.map(batch => batch.id));
  const threads = new Map(batches.map(batch => [batch.id, new Set(batch.comments.map(comment => comment.id))]));
  if (new Set(comments.map(comment => comment.id)).size !== comments.length
    || revisionIds.size !== revisions.length || batchIds.size !== batches.length
    || !comments.every(comment => Object.hasOwn(versions, comment.id))
    || batches.some(batch => !revisionIds.has(batch.revisionId) || (batch.submission && !revisionIds.has(batch.submission.revisionId)))
    || replies.some(reply => !threads.get(reply.batchId)?.has(reply.commentId) || !revisionIds.has(reply.revisionId))) return invalid();
  return {
    id, repoId, repoPath, agentDigest: agentDigest as string, reviewerDigest: reviewerDigest as string, closed,
    comments, versions, viewed: viewed as Record<string, string>, revisions, batches, replies,
  };
}
