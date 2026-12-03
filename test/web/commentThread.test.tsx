// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import type { Comment } from '../../src/shared/types';
import { CommentThread } from '../../src/web/components/CommentThread';
import { ReviewContext, type ReviewCtx } from '../../src/web/review-context';

afterEach(cleanup);

it('preserves a failed edit for retry and closes the editor after a successful save', async () => {
  Element.prototype.scrollIntoView = vi.fn();
  const comment: Comment = {
    id: 'c1', scope: 'line', text: 'original', status: 'open', outdated: false, createdAt: '2026-01-01',
    anchor: { path: 'a.txt', side: 'new', startLine: 2, endLine: 3, code: ['one', 'two'] },
  };
  const editComment = vi.fn<(id: string, text: string) => Promise<boolean>>()
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true);
  const context: ReviewCtx = {
    comments: [comment], draft: null,
    beginDraft() {}, setDraftText() {}, cancelDraft() {},
    async submitDraft() { return true; },
    async addFileComment() { return true; },
    editComment,
    async deleteComment() { return true; },
    async changeStatus() { return true; },
  };
  render(<ReviewContext.Provider value={context}><CommentThread comments={[comment]} /></ReviewContext.Provider>);
  expect(screen.getByText('lines 2–3')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  const input = screen.getByRole<HTMLTextAreaElement>('textbox');
  fireEvent.input(input, { target: { value: 'edited' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(editComment).toHaveBeenCalledWith('c1', 'edited'));
  expect(input.value).toBe('edited');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
  expect(editComment).toHaveBeenCalledTimes(2);
});
