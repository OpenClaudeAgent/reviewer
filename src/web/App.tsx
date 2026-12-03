import { useEffect, useState } from 'preact/hooks';
import type { Query } from './api';
import { CommentBox } from './components/CommentBox';
import { Toolbar } from './components/Toolbar';
import { CommentThread } from './components/CommentThread';
import { DiffView, type Layout } from './components/DiffView';
import { FileList } from './components/FileList';
import { LineHint } from './components/LineHint';
import { useTheme } from './useTheme';
import { ReviewContext, type ReviewCtx } from './review-context';
import { createSession, type Session } from './session';
import { reviewViewModel } from './view-model';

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

type SavedView = { repoId?: string; mode?: 'uncommitted' | 'branch'; base?: string };

function readView(): SavedView {
  try {
    return JSON.parse(localStorage.getItem('reviewer.view') ?? '{}') as SavedView;
  } catch {
    return {};
  }
}

export function App({ session: suppliedSession }: { session?: Session } = {}) {
  const [session] = useState(() => suppliedSession ?? createSession());
  const [, render] = useState(0);
  const [theme, toggleTheme] = useTheme();
  const [layout, setLayout] = useLayout();
  const [saved] = useState(readView);
  const [showResolved, setShowResolved] = useState(false);
  useEffect(() => {
    const off = session.subscribe(() => render((n) => n + 1));
    void session.initialize(new URLSearchParams(location.search).get('repo') ?? saved.repoId, { mode: saved.mode ?? 'uncommitted', base: saved.base });
    return () => { off(); session.dispose(); };
  }, [session]);
  const vm = reviewViewModel(session, showResolved);
  const { repoId, query, repos, branches, data, error, draft, comments: visible, open, repo, overall, gone, textDrafts } = vm;
  useEffect(() => {
    if (!repoId) return;
    try { localStorage.setItem('reviewer.view', JSON.stringify({ repoId, mode: query.mode, base: query.base })); } catch { /* unavailable */ }
  }, [repoId, query.mode, query.base]);
  const ctx: ReviewCtx = {
    comments: visible, draft, textDrafts,
    beginDraft: session.beginDraft, setDraftText: session.setDraftText, cancelDraft: session.cancelDraft,
    submitDraft: session.submitDraft, openTextDraft: session.openTextDraft, setTextDraft: session.setTextDraft,
    cancelTextDraft: session.cancelTextDraft,
    addFileComment: (path, text) => session.submitTextDraft(`file:${path}`, { scope: 'file', path, text }),
    editComment: session.editComment, deleteComment: session.deleteComment, changeStatus: session.changeStatus,
  };
  const copyPrompt = () => session.copyPrompt((text) => navigator.clipboard.writeText(text));
  const setQuery = (next: Query) => { if (repoId) session.activate(repoId, next); };
  return (
    <ReviewContext.Provider value={ctx}>
      <div class="app">
        <header class="topbar">
          <span class="title">Reviewer</span>
          {repo && <span>{repo.name}{data ? ` · ${data.branch}` : ''}</span>}
          <span class="spacer" />
          <label class="check"><input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved((e.target as HTMLInputElement).checked)} /> Show resolved</label>
          <button onClick={() => session.openTextDraft('overall')}>General comment</button>
          <div class="seg" role="group" aria-label="Layout">
            <button class={layout === 'unified' ? 'on' : ''} onClick={() => setLayout('unified')}>Unified</button>
            <button class={layout === 'split' ? 'on' : ''} onClick={() => setLayout('split')}>Split</button>
          </div>
          <button onClick={toggleTheme}>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</button>
          <button class="primary" disabled={open.length === 0} onClick={copyPrompt}>Copy as prompt ({open.length})</button>
        </header>
        <Toolbar
          repos={repos}
          repoId={repoId}
          query={query}
          branches={branches}
          onRepo={(id) => session.activate(id, query)}
          onQuery={setQuery}
          onAddRepo={session.addRepo}
          onRefresh={() => void session.refresh()}
        />
        <LineHint />
        {error && <div class="banner">{error} {vm.copyPending && <button onClick={() => void session.confirmCopy(vm.copyPending!)}>Retry confirmation</button>}</div>}
        <div class="layout">
          <FileList files={data?.files ?? []} comments={visible} viewed={data?.viewed ?? {}} onViewed={session.setViewed} />
          <main class="content">
            {textDrafts.overall && (
              <CommentBox
                key={`${repoId}:${query.mode}:${query.base ?? ''}`}
                initial={textDrafts.overall.text}
                onTextChange={(text) => session.setTextDraft('overall', text)}
                onCancel={() => session.cancelTextDraft('overall')}
                onSubmit={async (text) => {
                  await session.submitTextDraft('overall', { scope: 'overall', text });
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
