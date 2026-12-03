// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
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
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
  expect(editComment).toHaveBeenNthCalledWith(1, 'c1', 'edited');
  expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe('edited');
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
  expect(editComment).toHaveBeenNthCalledWith(2, 'c1', 'edited');
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
  expect(editComment).toHaveBeenCalledTimes(2);
});

it('offers actions matching each lifecycle status', () => {
  const base = { scope: 'overall', createdAt: '2026-01-01', outdated: false } as const;
  const sent: Comment = { ...base, id: 'sent', text: 'Awaiting follow-up', status: 'sent', outdated: true };
  const resolved: Comment = { ...base, id: 'resolved', text: 'Finished', status: 'resolved' };
  const changeStatus = vi.fn(async () => true);
  const deleteComment = vi.fn(async () => true);
  const context: ReviewCtx = {
    comments: [sent, resolved], draft: null,
    beginDraft() {}, setDraftText() {}, cancelDraft() {},
    async submitDraft() { return true; },
    async addFileComment() { return true; },
    async editComment() { return true; },
    deleteComment, changeStatus,
  };
  render(<ReviewContext.Provider value={context}><CommentThread comments={context.comments} /></ReviewContext.Provider>);
  expect(screen.getByText('outdated')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
  const [sentActions, resolvedActions] = screen.getAllByRole('button', { name: 'Reopen' });
  fireEvent.click(sentActions);
  expect(changeStatus).toHaveBeenLastCalledWith([sent.id], 'reopen');
  fireEvent.click(resolvedActions);
  expect(changeStatus).toHaveBeenLastCalledWith([resolved.id], 'reopen');
  fireEvent.click(screen.getByRole('button', { name: 'Resolve' }));
  expect(changeStatus).toHaveBeenLastCalledWith([sent.id], 'resolve');
  fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[1]);
  expect(deleteComment).toHaveBeenCalledWith(resolved.id);
});
