import { createEditorCursor } from './editorCursor';

/**
 * The list pages' cursors (`useEntityListPage`), one per window each: which
 * rule, skill, playbook, error or capture the page has open in its panel.
 * Kept for the next launch by `useRememberSelection` (`app.place.lists`).
 */
export const LIST_PAGE_CURSORS = {
  rules: createEditorCursor(),
  skills: createEditorCursor(),
  playbooks: createEditorCursor(),
  errors: createEditorCursor(),
  captures: createEditorCursor(),
};

/** A page built on `useEntityListPage`. */
export type ListPageId = keyof typeof LIST_PAGE_CURSORS;

export const LIST_PAGE_IDS = Object.keys(LIST_PAGE_CURSORS) as ListPageId[];
