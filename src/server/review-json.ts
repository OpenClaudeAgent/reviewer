import type { ReviewData } from '../application/review';
import type { Comment } from '../shared/types';
import { decodeCommentInput, isNonemptyString, isRecord } from './decode';

export type ReviewStorageErrorCode = 'review_invalid' | 'review_unsupported_version' | 'review_access_denied' | 'review_io_error';

export class ReviewStorageError extends Error {
  constructor(public code: ReviewStorageErrorCode, message: string, cause?: unknown) {
    super(message, { cause });
  }
}

export function isSavedComment(value: unknown): value is Comment {
  if (!isRecord(value) || !decodeCommentInput(value)) return false;
  const { id, status, outdated, createdAt } = value;
  return isNonemptyString(id) && isNonemptyString(createdAt) && Number.isFinite(Date.parse(createdAt))
    && typeof outdated === 'boolean' && (status === 'open' || status === 'sent' || status === 'answered' || status === 'resolved');
}

function invalid(): never {
  throw new ReviewStorageError('review_invalid', 'Saved review has an invalid format. The original file was preserved.');
}

export function decodeReview(raw: string): ReviewData {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return invalid();
  }
  if (!isRecord(value)) return invalid();
  const { version } = value;
  if (Object.hasOwn(value, 'version') && version !== 1) {
    if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) return invalid();
    throw new ReviewStorageError('review_unsupported_version', 'Saved review uses an unsupported version. The original file was preserved.');
  }

  if (Object.keys(value).some((key) => key !== 'version' && key !== 'comments' && key !== 'viewed')) return invalid();

  const comments = version === undefined && !Object.hasOwn(value, 'comments') ? [] : value.comments;
  const viewed = version === undefined && !Object.hasOwn(value, 'viewed') ? {} : value.viewed;
  if (!Array.isArray(comments) || !comments.every(isSavedComment) || !isRecord(viewed)) return invalid();
  if (new Set(comments.map(({ id }) => id)).size !== comments.length) return invalid();
  const entries = Object.entries(viewed);
  if (!entries.every(([path, hash]) => isNonemptyString(path) && isNonemptyString(hash))) return invalid();

  // Keep the validated properties intact on round trips, including extra properties on known comments.
  return { comments, viewed: viewed as Record<string, string> };
}

export function encodeReview(review: ReviewData): string {
  const raw = JSON.stringify({ version: 1, ...review }, null, 2);
  decodeReview(raw);
  return raw;
}
