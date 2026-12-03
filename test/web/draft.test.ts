import { describe, it, expect } from 'vitest';
import { startDraft } from '../../src/web/draft';
import type { FileDiff, Line } from '../../src/shared/types';

const add = (n: number, text: string): Line => ({ kind: 'add', newNo: n, text });
const file = (lines: Line[]): FileDiff => ({
  path: 'A.kt', status: 'modified', added: lines.length, removed: 0, collapsedByDefault: false, hash: 'h',
  hunks: [{ header: '@@', lines }],
});
const f1 = file([add(1, 'one'), add(2, 'two'), add(3, 'three')]);

describe('startDraft', () => {
  it('captures the code the user saw when the draft starts', () => {
    const d = startDraft(null, f1, 'new', 2, false);
    expect(d).toEqual({ path: 'A.kt', side: 'new', start: 2, end: 2, code: ['two'], text: '' });
  });

  it('extending widens the range and the code and keeps the typed text', () => {
    const first = { ...startDraft(null, f1, 'new', 1, false), text: 'half written' };
    const d = startDraft(first, f1, 'new', 3, true);
    expect(d).toMatchObject({ start: 1, end: 3, code: ['one', 'two', 'three'], text: 'half written' });
  });

  it('a click without shift starts a fresh draft', () => {
    const first = { ...startDraft(null, f1, 'new', 1, false), text: 'old text' };
    expect(startDraft(first, f1, 'new', 2, false)).toMatchObject({ start: 2, end: 2, text: '' });
  });

  it('does not extend across files or sides', () => {
    const first = startDraft(null, f1, 'new', 1, false);
    const otherFile = { ...f1, path: 'B.kt' };
    expect(startDraft(first, otherFile, 'new', 3, true)).toMatchObject({ path: 'B.kt', start: 3, end: 3 });
    expect(startDraft(first, f1, 'old', 3, true)).toMatchObject({ side: 'old', start: 3, end: 3 });
  });

  it('keeps its code when the file diff changes afterwards', () => {
    const d = startDraft(null, f1, 'new', 2, false);
    const f2 = file([add(1, 'inserted'), add(2, 'one'), add(3, 'two')]);
    expect(d.code).toEqual(['two']);
    // Extending to line 3 re-reads lines 2-3 from the file as it is now.
    expect(startDraft(d, f2, 'new', 3, true).code).toEqual(['one', 'two']);
  });
});
