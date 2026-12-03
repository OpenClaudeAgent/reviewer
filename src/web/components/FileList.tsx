import type { FileDiff } from '../../shared/types';

export function FileList({ files }: { files: FileDiff[] }) {
  return (
    <nav class="sidebar">
      <h3>{files.length} changed file{files.length === 1 ? '' : 's'}</h3>
      {files.map((f, i) => {
        const cut = f.path.lastIndexOf('/');
        return (
          <a key={f.path} class="file-item" href={`#file-${i}`}>
            {cut > 0 && <div class="dir">{f.path.slice(0, cut + 1)}</div>}
            <span class="name">{f.path.slice(cut + 1)}</span>
            <span class="counts">
              <span class="plus">+{f.added}</span> <span class="minus">−{f.removed}</span>
            </span>
          </a>
        );
      })}
    </nav>
  );
}
