import type { Comment } from './types';

export type AgentReplyInput = { commentId: string; text: string };
export type AgentReply = AgentReplyInput & {
  id: string;
  batchId: string;
  revisionId: string;
  author: 'agent';
};
export type AgentRevision = { id: string; branch: string; capturedAt: string };
export type AgentFeedback = {
  id: string;
  revisionId: string;
  comments: Comment[];
};
export type AgentReview = {
  id: string;
  repoId: string;
  closed: boolean;
  activeBatchId: string | null;
  revisions: AgentRevision[];
  replies: AgentReply[];
};
export type AgentJoin = {
  reviewId: string;
  url: string;
  agentToken: string;
};
export type AgentWait =
  | { kind: 'batch'; reviewId: string; batch: AgentFeedback }
  | { kind: 'closed'; reviewId: string }
  | { kind: 'pending' };
export type AgentSubmission = { kind: 'submitted'; reviewId: string; batchId: string; revisionId: string };
