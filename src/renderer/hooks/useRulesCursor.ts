import { LIST_PAGE_CURSORS } from './listPageCursors';

/** Which rule is open on the Rules page. One per window. */
export const useRulesCursor = LIST_PAGE_CURSORS.rules.use;

/** Opens a rule in the editor (from outside React too). */
export const selectRule = LIST_PAGE_CURSORS.rules.select;
