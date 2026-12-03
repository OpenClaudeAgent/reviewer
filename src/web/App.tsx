import { useEffect, useState } from 'preact/hooks';
import { api, type DiffResponse, type Query, type RepoInfo } from './api';
import { DiffView, type Layout } from './components/DiffView';
import { FileList } from './components/FileList';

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

  useEffect(() => {
    api.repos().then((list) => {
      setRepos(list);
      if (!repoId && list[0]) setRepoId(list[0].id);
    }).catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!repoId) return;
    api.diff(repoId, query).then((d) => { setData(d); setError(null); }).catch((e: Error) => setError(e.message));
  }, [repoId, query.mode, query.base]);

  const repo = repos.find((r) => r.id === repoId);
  return (
    <div class="app">
      <header class="topbar">
        <span class="title">Reviewer</span>
        {repo && <span>{repo.name}{data ? ` · ${data.branch}` : ''}</span>}
        <span class="spacer" />
        <div class="seg" role="group" aria-label="Layout">
          <button class={layout === 'unified' ? 'on' : ''} onClick={() => setLayout('unified')}>Unified</button>
          <button class={layout === 'split' ? 'on' : ''} onClick={() => setLayout('split')}>Split</button>
        </div>
        <button onClick={toggleTheme}>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</button>
      </header>
      {error && <div class="banner">{error}</div>}
      <div class="layout">
        <FileList files={data?.files ?? []} />
        <main class="content">{data ? <DiffView files={data.files} layout={layout} /> : !error && <div class="empty">Loading…</div>}</main>
      </div>
    </div>
  );
}
