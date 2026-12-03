import type { FileDiff } from '../../shared/types';
import { highlightLine } from '../highlight';
import { FileFrame } from './FileFrame';

const SIGN = { add: '+', del: '−', context: '' } as const;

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
  return (
    <FileFrame file={file} index={index}>
      <DiffTable file={file} />
    </FileFrame>
  );
}
