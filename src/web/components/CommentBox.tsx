import { useEffect, useRef, useState } from 'preact/hooks';

export function CommentBox(props: {
  onSubmit: (text: string) => void;
  onCancel: () => void;
  initial?: string;
  submitLabel?: string;
}) {
  const [text, setText] = useState(props.initial ?? '');
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const ok = text.trim().length > 0;
  return (
    <div class="comment-box">
      <textarea
        ref={ref}
        rows={3}
        value={text}
        placeholder="Write a comment… (Cmd+Enter to add, Esc to cancel)"
        onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && ok) props.onSubmit(text.trim());
          if (e.key === 'Escape') props.onCancel();
        }}
      />
      <div class="actions">
        <button onClick={props.onCancel}>Cancel</button>
        <button class="primary" disabled={!ok} onClick={() => props.onSubmit(text.trim())}>
          {props.submitLabel ?? 'Add comment'}
        </button>
      </div>
    </div>
  );
}
