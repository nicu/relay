import type { RefObject } from 'react';
import { adfMarkdown } from '../../shared/adf';
import { markdownAdf } from '../../shared/markdown-adf';
import {
  adfToEditor,
  editorToAdf,
  isEmptyAdf,
  type RichNode,
} from '../../shared/rich-text';
import type { RichTextEditorHandle } from '../primitives';
import { useComposerDraft } from './useComposerDraft';

/**
 * What's in the ask box: its words (kept per conversation while shown), as
 * Markdown, and the keys that open a menu. The `/` or `#` that opens one
 * isn't kept. Nothing here focuses the editor on those (its focus lands a
 * frame later, taking it back from the menu).
 */
export function useComposerEditor({
  owner,
  editor,
  onHash,
  onSlash,
}: {
  owner: string;
  editor: RefObject<RichTextEditorHandle | null>;
  /** `#` typed: the issues' menu. */
  onHash: () => void;
  /** `/` typed: the menu of what to add (skills, people, issues). */
  onSlash: () => void;
}) {
  const [draft, setDraft] = useComposerDraft(owner);
  const adf = draft ? editorToAdf(draft) : null;
  const empty = !adf || isEmptyAdf(adf);
  const text = adf && !empty ? adfMarkdown(adf) : '';

  /** Replaces what's written (Markdown), the caret at its end. */
  const write = (markdown: string) => {
    const doc = adfToEditor(markdown ? markdownAdf(markdown) : null);
    editor.current?.setContent(doc);
    setDraft(doc);
    editor.current?.focus();
  };
  const clear = () => {
    setDraft(null);
    editor.current?.setContent(adfToEditor(null));
  };

  const onChange = (doc: RichNode) => {
    setDraft(doc);
    // `#` or `/` just typed, at the start of a line or after a space: the
    // text grew (not a deletion that left the caret after one).
    const before = editor.current?.textBeforeCaret() ?? '';
    const key = /(^|\s)([#/])$/.exec(before)?.[2];
    if (key && textLength(doc) > (draft ? textLength(draft) : 0)) {
      editor.current?.deleteBeforeCaret(1);
      if (key === '#') onHash();
      else onSlash();
    }
  };

  return { draft, empty, text, write, clear, onChange };
}

/** How many characters of text a document holds, without converting it. */
function textLength(node: RichNode): number {
  return (
    (node.text?.length ?? 0) +
    (node.content ?? []).reduce((sum, child) => sum + textLength(child), 0)
  );
}
