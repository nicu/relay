/** Longest selection a skill is given: a page of text, not a whole thread. */
const SELECTION_MAX = 20_000;

/**
 * The text selected in the window now (a comment's words, part of a
 * description), trimmed; none: undefined. Read when a menu opens or a
 * command runs, before anything takes the focus and the selection with it.
 */
export function selectedText(): string | undefined {
  const text = window.getSelection()?.toString().trim();
  return text ? text.slice(0, SELECTION_MAX) : undefined;
}
