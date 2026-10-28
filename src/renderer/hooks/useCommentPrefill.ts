import { useEffect, useRef } from 'react';

/**
 * Text a comment box opens with, asked for before its issue shows (a mail's
 * Comment, docs/plans/email.md › Proposals): held per issue, per window,
 * until that issue's composer takes it.
 */
const pending = new Map<string, string>();
const listeners = new Set<() => void>();

/** The issue's comment box opens with this Markdown, to edit and post. */
export function prefillComment(key: string, markdown: string) {
  pending.set(key, markdown);
  for (const listener of listeners) listener();
}

/**
 * The composer of `key` takes text left for it: at once when it's there
 * already, else as it mounts. Taken once.
 */
export function useCommentPrefill(
  key: string,
  take: (markdown: string) => void,
) {
  const latest = useRef(take);
  latest.current = take;
  useEffect(() => {
    const check = () => {
      const text = pending.get(key);
      if (text === undefined) return;
      pending.delete(key);
      latest.current(text);
    };
    check();
    listeners.add(check);
    return () => {
      listeners.delete(check);
    };
  }, [key]);
}
