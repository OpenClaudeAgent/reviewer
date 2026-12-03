// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { App } from '../../src/web/App';
import { createSession, type SessionClient } from '../../src/web/session';

afterEach(() => {
  cleanup();
  localStorage.clear();
});
it('renders and acts through an injected session', async () => {
  Element.prototype.scrollIntoView = vi.fn();
  const client: SessionClient = {
    repos: vi.fn().mockResolvedValue([{ id: 'repo', path: '/repo', name: 'Example' }]),
    branches: vi.fn().mockResolvedValue({ local: [], remote: [], defaultBase: null }),
    diff: vi.fn().mockResolvedValue({ branch: 'main', files: [], comments: [], viewed: {} }),
    subscribe: vi.fn().mockReturnValue(vi.fn()),
    addRepo: vi.fn(),
    addComment: vi.fn().mockResolvedValue({}),
    editComment: vi.fn(),
    deleteComment: vi.fn(),
    changeCommentStatus: vi.fn(),
    setViewed: vi.fn(),
  };
  render(<App session={createSession(client)} />);
  await screen.findByText('No changes to review.');
  expect(screen.getByText('Example · main')).toBeTruthy();
  fireEvent.click(screen.getByText('General comment'));
  fireEvent.input(screen.getByPlaceholderText(/Write a comment/), { target: { value: 'Review text' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add comment' }));
  await waitFor(() =>
    expect(client.addComment).toHaveBeenCalledWith(
      'repo',
      { mode: 'uncommitted', base: undefined },
      { scope: 'overall', text: 'Review text' },
    ),
  );
  await waitFor(() => expect(screen.queryByPlaceholderText(/Write a comment/)).toBeNull());
});

it('shows the active review draft when switching quickly between repositories with the same file', async () => {
  Element.prototype.scrollIntoView = vi.fn();
  const file = { path: 'same.txt', status: 'modified' as const, added: 1, removed: 0, hash: 'h', collapsedByDefault: false, hunks: [{ header: '@@', lines: [{ kind: 'add' as const, newNo: 1, text: 'code' }] }] };
  const client: SessionClient = {
    repos: vi.fn().mockResolvedValue([{ id: 'a', path: '/a', name: 'A' }, { id: 'b', path: '/b', name: 'B' }]),
    branches: vi.fn().mockResolvedValue({ local: [], remote: [], defaultBase: null }),
    diff: vi.fn().mockResolvedValue({ branch: 'main', files: [file], comments: [], viewed: {} }),
    subscribe: vi.fn().mockReturnValue(vi.fn()), addRepo: vi.fn(), addComment: vi.fn(), editComment: vi.fn(),
    deleteComment: vi.fn(), changeCommentStatus: vi.fn(), setViewed: vi.fn(),
  };
  const session = createSession(client);
  render(<App session={session} />);
  await screen.findByText('code');
  fireEvent.click(screen.getByRole('button', { name: 'Comment on whole file' }));
  fireEvent.input(screen.getByPlaceholderText(/Write a comment/), { target: { value: 'draft A' } });
  fireEvent.change(screen.getByLabelText('Repo'), { target: { value: 'b' } });
  await screen.findByText('B · main');
  fireEvent.click(screen.getByRole('button', { name: 'Comment on whole file' }));
  fireEvent.input(screen.getByPlaceholderText(/Write a comment/), { target: { value: 'draft B' } });
  fireEvent.change(screen.getByLabelText('Repo'), { target: { value: 'a' } });
  await screen.findByText('A · main');
  expect((screen.getByPlaceholderText(/Write a comment/) as HTMLTextAreaElement).value).toBe('draft A');
  fireEvent.change(screen.getByLabelText('Repo'), { target: { value: 'b' } });
  await screen.findByText('B · main');
  expect((screen.getByPlaceholderText(/Write a comment/) as HTMLTextAreaElement).value).toBe('draft B');
});

it('exposes review controls, saved comments, and retry after copy confirmation fails', async () => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.setItem('reviewer.layout', 'split');
  const comment = { id: 'one', scope: 'overall' as const, text: 'Please review', status: 'open' as const, outdated: false, createdAt: '2026-01-01' };
  const gone = { ...comment, id: 'two', scope: 'file' as const, path: 'gone.txt', text: 'Missing file' };
  const resolved = { ...comment, id: 'three', text: 'Done', status: 'resolved' as const };
  const changeCommentStatus = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ ok: true });
  const clipboard = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: clipboard } });
  const client: SessionClient = {
    repos: vi.fn().mockResolvedValue([{ id: 'repo', path: '/repo', name: 'Example' }]),
    branches: vi.fn().mockResolvedValue({ local: ['main'], remote: [], defaultBase: 'main' }),
    diff: vi.fn().mockResolvedValue({ branch: 'main', files: [], comments: [comment, gone, resolved], viewed: {} }),
    subscribe: vi.fn().mockReturnValue(vi.fn()), addRepo: vi.fn(), addComment: vi.fn(), editComment: vi.fn(),
    deleteComment: vi.fn(), changeCommentStatus, setViewed: vi.fn(),
  };
  render(<App session={createSession(client)} />);
  await screen.findByText('Please review');
  expect(screen.getByText('Missing file')).toBeTruthy();
  expect(screen.queryByText('Done')).toBeNull();
  fireEvent.click(screen.getByLabelText('Show resolved')); expect(screen.getByText('Done')).toBeTruthy();
  fireEvent.click(screen.getByText('Unified')); fireEvent.click(screen.getByText('Split'));
  fireEvent.click(screen.getByText('Dark theme')); expect(screen.getByText('Light theme')).toBeTruthy();
  fireEvent.click(screen.getByText('General comment')); fireEvent.click(screen.getByText('Cancel'));
  fireEvent.click(screen.getByText('Copy as prompt (2)'));
  await screen.findByText(/Copied, but confirmation failed/);
  expect(clipboard).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByText('Retry confirmation'));
  await waitFor(() => expect(changeCommentStatus).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByText('Refresh'));
  await waitFor(() => expect(client.diff).toHaveBeenCalledTimes(3));
  fireEvent.click(screen.getByText('Branch vs base'));
  await waitFor(() => expect(client.diff).toHaveBeenCalledWith('repo', { mode: 'branch', base: 'main' }));
});
