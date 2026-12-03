import type { FileDiff, Line } from '../../shared/types';
import { highlightLine } from '../highlight';
import { pairLines } from '../pairLines';
import { FileFrame } from './FileFrame';

function Half({ path, line, side }: { path: string; line?: Line; side: 'old' | 'new' }) {
  if (!line) return <div class="half empty-half" />;
  const no = side === 'old' ? line.oldNo : line.newNo;
  return (
    <div class={`half ${line.kind}`}>
      <span class="no">{no ?? ''}</span>
      <span class="sign">{line.kind === 'add' ? '+' : line.kind === 'del' ? '−' : ''}</span>
      <code class="code" dangerouslySetInnerHTML={{ __html: highlightLine(path, line.text.replace(/\r$/, '')) || ' ' }} />
    </div>
  );
}

function SplitTable({ file }: { file: FileDiff }) {
  return (
    <div class="diff split">
      {file.hunks.map((h, i) => (
        <div key={i}>
          <div class="hunk-head">{h.header}</div>
          {pairLines(h).map((row, j) => (
            <div key={j} class="split-row">
              <Half path={file.path} line={row.left} side="old" />
              <Half path={file.path} line={row.right} side="new" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function SplitFile({ file, index }: { file: FileDiff; index: number }) {
  return (
    <FileFrame file={file} index={index}>
      <SplitTable file={file} />
    </FileFrame>
  );
}
