import type { Comment, FileDiff } from '../../shared/types';

function countFor(path: string, comments: Comment[]): number {
  return comments.filter((c) => (c.scope === 'file' ? c.path === path : c.scope === 'line' && c.anchor?.path === path)).length;
}

export function FileList({ files, comments }: { files: FileDiff[]; comments: Comment[] }) {
  return (
    <nav class="sidebar">
      <h3>{files.length} changed file{files.length === 1 ? '' : 's'}</h3>
      {files.map((f, i) => {
        const cut = f.path.lastIndexOf('/');
        const n = countFor(f.path, comments);
        return (
          <a key={f.path} class="file-item" href={`#file-${i}`}>
            {cut > 0 && <div class="dir">{f.path.slice(0, cut + 1)}</div>}
            <span class="name">{f.path.slice(cut + 1)}</span>
            <span class="counts">
              <span class="plus">+{f.added}</span> <span class="minus">−{f.removed}</span>
            </span>
            {n > 0 && <span class="badge warn" title={`${n} comment${n === 1 ? '' : 's'}`}>💬 {n}</span>}
          </a>
        );
      })}
    </nav>
  );
}
