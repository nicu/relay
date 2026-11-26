import { useEffect, type RefObject } from 'react';
import { issueTagNodes } from '../../shared/rich-text';
import type { RichTextEditorHandle } from '../primitives';

// The issue the Assistant page's next new chat is about, tagged in its box
// once it shows: `assistant.open { subject }` there doesn't leave the page.
let queued: string | null = null;

/** The next new chat's box tags `key` (`#KEY`). */
export function tagNextNewChat(key: string) {
  queued = key;
}

/** A new chat's box takes the queued tag, once, as it shows. */
export function useNewChatTag(
  newChat: boolean,
  editor: RefObject<RichTextEditorHandle | null>,
) {
  useEffect(() => {
    if (!newChat || !queued) return;
    const key = queued;
    queued = null;
    editor.current?.insertNodes(issueTagNodes(key));
    editor.current?.focus();
  });
}
