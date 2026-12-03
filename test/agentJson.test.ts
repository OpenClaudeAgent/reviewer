import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { ReviewSession } from '../src/domain/agent-review';
import type { Comment } from '../src/shared/types';
import { decodeAgentReview } from '../src/server/agent-json';
import { createAgentReviewStorage } from '../src/server/agent-store';

function fixture(): ReviewSession {
  const timestamp = '2026-01-01T00:00:00.000Z';
  const comment: Comment = {
    id: randomUUID(), scope: 'overall', status: 'answered', text: 'Please revise', createdAt: timestamp, outdated: false,
  };
  const initial = { id: randomUUID(), branch: 'main', capturedAt: timestamp, patch: 'original patch' };
  const submitted = { ...initial, id: randomUUID(), patch: 'updated checkout' };
  const reply = { commentId: comment.id, text: 'Revised' };
  const batch = {
    id: randomUUID(), revisionId: initial.id, comments: [{ ...comment, status: 'open' as const }],
    versions: { [comment.id]: 2 }, delivered: true, submission: { revisionId: submitted.id, replies: [reply] },
  };
  return {
    id: randomUUID(), repoId: 'repo', repoPath: '/repo',
    agentDigest: 'a'.repeat(64), reviewerDigest: 'b'.repeat(64), closed: false,
    comments: [comment], viewed: { 'file.txt': 'hash' }, versions: { [comment.id]: 3 },
    revisions: [initial, submitted], batches: [batch],
    replies: [{ ...reply, id: randomUUID(), batchId: batch.id, revisionId: submitted.id, author: 'agent' }],
  };
}

it('round-trips an answered review with private permissions', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'reviewer-agent-store-'));
  try {
    const review = fixture();
    const store = createAgentReviewStorage(dataDir);
    expect(await store.load(review.id)).toBeUndefined();
    await store.save(review);
    expect(await store.load(review.id)).toEqual(review);
    const file = join(dataDir, 'agent-reviews', `${review.id}.json`);
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    expect(JSON.parse(await readFile(file, 'utf8')).version).toBe(1);
    expect(await store.load('../server')).toBeUndefined();
  } finally {
    await rm(dataDir, { recursive: true, force: true });
  }
});

it('preserves the original corrupt file and rejects a mismatched identity', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'reviewer-agent-corroption-'));
  try {
    const review = fixture();
    const directory = join(dataDir, 'agent-reviews');
    const file = join(directory, `${review.id}.json`);
    await mkdir(directory);
    const store = createAgentReviewStorage(dataDir);
    for (const contents of ['{ broken', JSON.stringify({ version: 1, ...review, id: randomUUID() })]) {
      await writeFile(file, contents, { mode: 0o600 });
      await expect(store.load(review.id)).rejects.toThrow('The original file was preserved.');
      expect(await readFile(file, 'utf8')).toBe(contents);
    }
  } finally {
    await rm(dataDir, { recursive: true, force: true });
  }
});

it('rejects unsupported schemas and inconsistent batch, reply and revision references', () => {
  const review = fixture();
  expect(() => decodeAgentReview(JSON.stringify({ ...review, version: 2 }), review.id)).toThrow('unsupported version');
  for (const changed of [
    { agentDigest: 'visible credential' },
    { versions: {} },
    { comments: [review.comments[0], review.comments[0]] },
    { revisions: [{ ...review.revisions[0], capturedAt: 'yesterday' }] },
    { revisions: [review.revisions[0], review.revisions[0]] },
    { batches: [{ ...review.batches[0], versions: { [review.comments[0].id]: -1 } }] },
    { batches: [{ ...review.batches[0], revisionId: randomUUID() }] },
    { batches: [{ ...review.batches[0], submission: { ...review.batches[0].submission, revisionId: randomUUID() } }] },
    { replies: [{ ...review.replies[0], commentId: randomUUID() }] },
    { replies: [{ ...review.replies[0], revisionId: randomUUID() }] },
    { replies: [{ ...review.replies[0], author: 'reviewer' }] },
  ]) {
    expect(() => decodeAgentReview(JSON.stringify({ version: 1, ...review, ...changed }), review.id))
      .toThrow('invalid format');
  }
});
