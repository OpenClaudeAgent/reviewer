import type { Comment, CommentStatus } from '../shared/types';

const setStatus = (comments: Comment[], pick: (c: Comment) => boolean, status: CommentStatus): Comment[] =>
  comments.map((c) => (pick(c) ? { ...c, status } : c));

/** "Copy as prompt" sends every open comment: they become "sent". */
export const applyCopy = (comments: Comment[]): Comment[] => setStatus(comments, (c) => c.status === 'open', 'sent');

/** A sent comment the AI got wrong goes back to open so it is part of the next copy. */
export const reopen = (comments: Comment[], id: string): Comment[] =>
  setStatus(comments, (c) => c.id === id && c.status === 'sent', 'open');

export const resolve = (comments: Comment[], id: string): Comment[] => setStatus(comments, (c) => c.id === id, 'resolved');

export const visibleComments = (comments: Comment[], showResolved: boolean): Comment[] =>
  showResolved ? comments : comments.filter((c) => c.status !== 'resolved');
