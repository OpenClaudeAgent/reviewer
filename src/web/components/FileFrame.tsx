import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { FileDiff } from '../../shared/types';
import { LazyBody } from './LazyBody';

export function fileLabel(f: FileDiff): string {
  if (f.status === 'renamed') return `renamed from ${f.oldPath}`;
  return f.status === 'modified' ? '' : f.status;
}

/** The header, collapse button and lazy body shared by the Unified and Split views. */
export function FileFrame({ file, index, children }: { file: FileDiff; index: number; children: ComponentChildren }) {
  const [open, setOpen] = useState(!file.collapsedByDefault);
  const label = fileLabel(file);
  return (
    <section class="file" id={`file-${index}`}>
      <header class="file-head">
        <span class="path">{file.path}</span>
        {label && <span class="badge">{label}</span>}
        <span class="spacer" />
        <span class="plus">+{file.added}</span>
        <span class="minus">−{file.removed}</span>
        {file.hunks.length > 0 && <button onClick={() => setOpen(!open)}>{open ? 'Hide diff' : 'Show diff'}</button>}
      </header>
      {file.status === 'binary' && <div class="binary-note">Binary file, not shown.</div>}
      {open && file.hunks.length > 0 && <LazyBody>{children}</LazyBody>}
    </section>
  );
}
