import type { RichNode } from '../../shared/rich-text';
import { createLocalStore, useLocalStore } from './localStore';

// Each chat's unsent words, by the box's owner (the issue, else the chat).
const drafts = createLocalStore<Record<string, RichNode>>({});

/**
 * The ask box's unsent words for one chat, kept by the window rather than
 * the box: every view that shows the chat (an issue's page, My work's or an
 * epic's side panel) picks them up where they were left.
 */
export function useComposerDraft(owner: string) {
  const draft = useLocalStore(drafts)[owner];
  const setDraft = (doc: RichNode | null) => {
    const { [owner]: _left, ...rest } = drafts.get();
    drafts.set(doc ? { ...rest, [owner]: doc } : rest);
  };
  return [draft, setDraft] as const;
}

/** A chat's unsent words now, outside React; none: nothing written. */
export const readComposerDraft = (owner: string): RichNode | undefined =>
  drafts.get()[owner];

/** Hands `from`'s unsent words to `to` (a new chat kept in Chats). */
export function moveComposerDraft(from: string, to: string) {
  const { [from]: doc, ...rest } = drafts.get();
  if (doc) drafts.set({ ...rest, [to]: doc });
}
