import { watch } from 'chokidar';
import { relative, sep } from 'node:path';

// Directories that are never source and can be huge in mobile repos.
const HEAVY = new Set(['node_modules', 'build', '.gradle', 'Pods', 'DerivedData', '.idea', '.build', '.kotlin']);

/** rel = path relative to the repo root. Inside .git only HEAD, index and refs matter. */
export function shouldIgnore(rel: string): boolean {
  const parts = rel.split(sep).filter(Boolean);
  if (parts.length === 0) return false;
  if (parts[0] === '.git') {
    if (parts.length === 1) return false;
    return !(parts[1] === 'HEAD' || parts[1] === 'index' || parts[1] === 'refs');
  }
  return parts.some((p) => HEAVY.has(p));
}

export function watchRepo(repo: string, onChange: () => void, debounceMs = 300, onError?: (e: unknown) => void) {
  let timer: NodeJS.Timeout | undefined;
  const watcher = watch(repo, {
    ignoreInitial: true,
    ignored: (p: string) => shouldIgnore(relative(repo, p)),
  });
  watcher.on('all', () => {
    clearTimeout(timer);
    timer = setTimeout(onChange, debounceMs);
  });
  // An EventEmitter 'error' with no listener throws and would take down the whole server.
  watcher.on('error', (e) => onError?.(e));
  const ready = new Promise<void>((resolve) => watcher.once('ready', () => resolve()));
  return {
    watcher,
    ready,
    close: async () => {
      clearTimeout(timer);
      await watcher.close();
    },
  };
}
