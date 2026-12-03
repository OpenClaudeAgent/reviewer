import type { Anchor, Comment, FileDiff, Mode } from './types';

export type RepoInfo = { id: string; path: string; name: string };
export type Query = { mode: Mode; base?: string };
export type DiffResponse = { files: FileDiff[]; comments: Comment[]; viewed: Record<string, string>; branch: string };
export type Branches = { local: string[]; remote: string[]; defaultBase: string | null };
export type NewComment = { scope: Comment['scope']; text: string; anchor?: Anchor; path?: string };
export type ReviewErrorResponse = { error: string; code: string };
