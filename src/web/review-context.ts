import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { Comment, CommentStatus, FileDiff } from '../shared/types';
import type { Side } from './placement';

export type Draft = { path: string; side: Side; start: number; end: number };

export type ReviewCtx = {
  comments: Comment[]; // already filtered by "show resolved"
  draft: Draft | null;
  beginDraft(path: string, side: Side, line: number, extend: boolean): void;
  cancelDraft(): void;
  submitDraft(file: FileDiff, text: string): Promise<void>;
  addFileComment(path: string, text: string): Promise<void>;
  editComment(id: string, text: string): Promise<void>;
  deleteComment(id: string): Promise<void>;
  setStatus(ids: string[], status: CommentStatus): Promise<void>;
};

export const ReviewContext = createContext<ReviewCtx>(null as unknown as ReviewCtx);
export const useReview = () => useContext(ReviewContext);
