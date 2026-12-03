import type { FileDiff } from '../../shared/types';
import { UnifiedFile } from './UnifiedFile';

export function DiffView({ files }: { files: FileDiff[] }) {
  if (files.length === 0) return <div class="empty">No changes to review.</div>;
  return (
    <>
      {files.map((f, i) => (
        <UnifiedFile key={f.path} file={f} index={i} />
      ))}
    </>
  );
}
