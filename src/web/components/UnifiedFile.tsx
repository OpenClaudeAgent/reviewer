import { useState } from 'preact/hooks';
import type { FileDiff } from '../../shared/types';
import { highlightLine } from '../highlight';
import { LazyBody } from './LazyBody';

const SIGN = { add: '+', del: '−', context: '' } as const;

export function fileLabel(f: FileDiff): string {
  if (f.status === 'renamed') return `renamed from ${f.oldPath}`;
  return f.status === 'modified' ? '' : f.status;
}

function DiffTable({ file }: { file: FileDiff }) {
  return (
    <div class="diff">
      {file.hunks.map((h, i) => (
        <div key={i}>
          <div class="hunk-head">{h.header}</div>
          {h.lines.map((l, j) => (
            <div key={j} class={`row ${l.kind}`}>
              <span class="no">{l.oldNo ?? ''}</span>
              <span class="no">{l.newNo ?? ''}</span>
              <span class="sign">{SIGN[l.kind]}</span>
              <code class="code" dangerouslySetInnerHTML={{ __html: highlightLine(file.path, l.text.replace(/\r$/, '')) || ' ' }} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function UnifiedFile({ file, index }: { file: FileDiff; index: number }) {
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
      {open && file.hunks.length > 0 && (
        <LazyBody>
          <DiffTable file={file} />
        </LazyBody>
      )}
    </section>
  );
}
