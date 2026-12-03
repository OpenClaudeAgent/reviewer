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
