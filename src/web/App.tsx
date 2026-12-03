import { useCallback, useEffect, useState } from 'preact/hooks';
import type { CommentStatus, FileDiff } from '../shared/types';
import { buildPrompt } from '../shared/prompt';
import { api, type DiffResponse, type Query, type RepoInfo } from './api';
import { CommentBox } from './components/CommentBox';
import { CommentThread } from './components/CommentThread';
import { DiffView, type Layout } from './components/DiffView';
import { FileList } from './components/FileList';
import { visibleComments } from './lifecycle';
import { codeFor, goneComments } from './placement';
import { ReviewContext, type Draft, type ReviewCtx } from './review-context';

type Theme = 'light' | 'dark';

function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme as Theme) || 'light');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('reviewer.theme', theme);
    } catch {
      /* private mode: the theme just is not remembered */
    }
  }, [theme]);
  return [theme, () => setTheme(theme === 'dark' ? 'light' : 'dark')];
}

function useLayout(): [Layout, (l: Layout) => void] {
  const [layout, setLayout] = useState<Layout>(() => {
    try {
      return localStorage.getItem('reviewer.layout') === 'split' ? 'split' : 'unified';
    } catch {
      return 'unified';
    }
  });
  return [
    layout,
    (l) => {
      setLayout(l);
      try {
        localStorage.setItem('reviewer.layout', l);
      } catch {
        /* not remembered */
      }
    },
  ];
}

export function App() {
  const [theme, toggleTheme] = useTheme();
  const [layout, setLayout] = useLayout();
  const [repos, setRepos] = useState<RepoInfo[]>([]);
  const [repoId, setRepoId] = useState<string | null>(new URLSearchParams(location.search).get('repo'));
  const [query] = useState<Query>({ mode: 'uncommitted' });
  const [data, setData] = useState<DiffResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [generalOpen, setGeneralOpen] = useState(false);

  useEffect(() => {
    api.repos().then((list) => {
      setRepos(list);
      if (!repoId && list[0]) setRepoId(list[0].id);
    }).catch((e: Error) => setError(e.message));
  }, []);

  const load = useCallback(async () => {
    if (!repoId) return;
    try {
      setData(await api.diff(repoId, query));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [repoId, query.mode, query.base]);
  useEffect(() => { void load(); }, [load]);

  /** Run an API change, then re-read the diff so the page always shows the server's state. */
  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const all = data?.comments ?? [];
  const visible = visibleComments(all, showResolved);
  const open = all.filter((c) => c.status === 'open');
  const repo = repos.find((r) => r.id === repoId);

  const ctx: ReviewCtx = {
    comments: visible,
    draft,
    beginDraft: (path, side, line, extend) =>
      setDraft((d) =>
        extend && d && d.path === path && d.side === side
          ? { ...d, start: Math.min(d.start, line), end: Math.max(d.end, line) }
          : { path, side, start: line, end: line },
      ),
    cancelDraft: () => setDraft(null),
    submitDraft: (file: FileDiff, text: string) =>
      run(async () => {
        if (!draft || !repoId) return;
        await api.addComment(repoId, query, {
          scope: 'line',
          text,
          anchor: { path: draft.path, side: draft.side, startLine: draft.start, endLine: draft.end, code: codeFor(file, draft.side, draft.start, draft.end) },
        });
        setDraft(null);
      }),
    addFileComment: (path, text) => run(() => api.addComment(repoId!, query, { scope: 'file', path, text })),
    editComment: (id, text) => run(() => api.editComment(repoId!, query, id, text)),
    deleteComment: (id) => run(() => api.deleteComment(repoId!, query, id)),
    setStatus: (ids: string[], status: CommentStatus) => run(() => api.setStatus(repoId!, query, ids, status)),
  };

  const copyPrompt = async () => {
    const text = buildPrompt(
      { repoName: repo?.name ?? 'the repository', mode: query.mode, base: query.base, branch: data?.branch },
      all,
    );
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setError('Could not copy to the clipboard. Nothing was marked as sent.');
      return;
    }
    await run(() => api.setStatus(repoId!, query, open.map((c) => c.id), 'sent'));
  };

  const overall = visible.filter((c) => c.scope === 'overall');
  const gone = data ? goneComments(data.files, visible) : [];

  return (
    <ReviewContext.Provider value={ctx}>
      <div class="app">
        <header class="topbar">
          <span class="title">Reviewer</span>
          {repo && <span>{repo.name}{data ? ` · ${data.branch}` : ''}</span>}
          <span class="spacer" />
          <label class="check"><input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved((e.target as HTMLInputElement).checked)} /> Show resolved</label>
          <button onClick={() => setGeneralOpen(true)}>General comment</button>
          <div class="seg" role="group" aria-label="Layout">
            <button class={layout === 'unified' ? 'on' : ''} onClick={() => setLayout('unified')}>Unified</button>
            <button class={layout === 'split' ? 'on' : ''} onClick={() => setLayout('split')}>Split</button>
          </div>
          <button onClick={toggleTheme}>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</button>
          <button class="primary" disabled={open.length === 0} onClick={copyPrompt}>Copy as prompt ({open.length})</button>
        </header>
        {error && <div class="banner">{error}</div>}
        <div class="layout">
          <FileList files={data?.files ?? []} comments={visible} />
          <main class="content">
            {generalOpen && (
              <CommentBox
                onCancel={() => setGeneralOpen(false)}
                onSubmit={async (text) => {
                  await run(() => api.addComment(repoId!, query, { scope: 'overall', text }));
                  setGeneralOpen(false);
                }}
              />
            )}
            {overall.length > 0 && <CommentThread comments={overall} />}
            {data ? <DiffView files={data.files} layout={layout} /> : !error && <div class="empty">Loading…</div>}
            {gone.length > 0 && (
              <section class="file">
                <header class="file-head"><span class="path">Files no longer changed</span></header>
                <div class="row-extra pad"><CommentThread comments={gone} /></div>
              </section>
            )}
          </main>
        </div>
      </div>
    </ReviewContext.Provider>
  );
}
