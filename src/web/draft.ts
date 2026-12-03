import type { FileDiff } from '../shared/types';
import { codeFor, type Side } from './placement';

/** A comment being written on a line or line range. It keeps the code the reviewer saw, and the typed
 *  text, so a live refresh that moves lines around cannot change or wipe either. */
export type Draft = { path: string; side: Side; start: number; end: number; code: string[]; text: string };

export function startDraft(prev: Draft | null, file: FileDiff, side: Side, line: number, extend: boolean): Draft {
  if (extend && prev && prev.path === file.path && prev.side === side) {
    const start = Math.min(prev.start, line);
    const end = Math.max(prev.end, line);
    const code = codeFor(file, side, start, end);
    // A range across a gap between hunks has missing lines: start over on the clicked line instead.
    if (code.length === end - start + 1) return { ...prev, start, end, code };
  }
  return { path: file.path, side, start: line, end: line, code: codeFor(file, side, line, line), text: '' };
}
