import { describe, it, expect } from 'vitest';
import { applyCopy, reopen, resolve, visibleComments } from '../../src/web/lifecycle';
import type { Comment } from '../../src/shared/types';

const c = (id: string, status: Comment['status'], outdated = false): Comment => ({
  id, scope: 'overall', text: id, status, outdated, createdAt: 'x',
});

describe('comment lifecycle', () => {
  it('applyCopy marks only open comments sent', () => {
    const out = applyCopy([c('a', 'open'), c('b', 'sent'), c('c', 'resolved')]);
    expect(out.map((x) => x.status)).toEqual(['sent', 'sent', 'resolved']);
  });

  it('reopen returns a sent comment to open and leaves others alone', () => {
    const out = reopen([c('a', 'sent'), c('b', 'sent')], 'a');
    expect(out.map((x) => x.status)).toEqual(['open', 'sent']);
    expect(reopen([c('a', 'resolved')], 'a')[0].status).toBe('resolved');
  });

  it('resolved comments are hidden unless shown', () => {
    const list = [c('a', 'open'), c('b', 'resolved'), c('c', 'sent')];
    expect(visibleComments(list, false).map((x) => x.id)).toEqual(['a', 'c']);
    expect(visibleComments(list, true).map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });

  it('outdated flag is preserved when resolving', () => {
    const out = resolve([c('a', 'open', true)], 'a');
    expect(out[0]).toMatchObject({ status: 'resolved', outdated: true });
  });

  it('functions do not mutate their input', () => {
    const input = [c('a', 'open')];
    applyCopy(input);
    resolve(input, 'a');
    expect(input[0].status).toBe('open');
  });
});
