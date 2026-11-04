import type { RefObject } from 'react';
// Until `adfMarkdown` moves to shared (contract request): pure, no Jira calls.
import { adfMarkdown } from '../../shared/adf';
import { markdownAdf } from '../../shared/markdown-adf';
import {
  adfToEditor,
  editorToAdf,
  isEmptyAdf,
  tagIssue,
  type RichNode,
} from '../../shared/rich-text';
import type { RichTextEditorHandle } from '../primitives';
import { canRunCommand, runCommand } from './useCommands';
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
}: {
  owner: string;
  editor: RefObject<RichTextEditorHandle | null>;
  /** `#` typed: the issues' menu. */
  onHash: () => void;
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
  /**
   * Tags an issue (✦'s `#KEY`), in place of `replace`'s tag, keeping what's
   * written; focused, the caret at the end.
   */
  const tag = (key: string, replace: string | null) => {
    const doc = tagIssue(draft ?? adfToEditor(null), key, replace);
    editor.current?.setContent(doc);
    setDraft(doc);
    editor.current?.focus();
  };
  const clear = () => {
    setDraft(null);
    editor.current?.setContent(adfToEditor(null));
  };

  const onChange = (doc: RichNode) => {
    const nextAdf = editorToAdf(doc);
    const next = isEmptyAdf(nextAdf) ? '' : adfMarkdown(nextAdf);
    setDraft(doc);
    // `/` typed into an empty box: the recipes, run on pick.
    if (!text && next.trim() === '/' && canRunCommand('assistant.recipes')) {
      clear();
      void runCommand('assistant.recipes', { atComposer: true });
      return;
    }
    // `#` just typed, at the start of a line or after a space.
    const before = editor.current?.textBeforeCaret() ?? '';
    if (/(^|\s)#$/.test(before) && next.length > text.length) {
      editor.current?.deleteBeforeCaret(1);
      onHash();
    }
  };

  return { draft, empty, text, write, tag, clear, onChange };
}
