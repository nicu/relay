import { LIST_PAGE_CURSORS } from './listPageCursors';

/** Which error the Errors page shows in its panel (its id). One per window. */
export const useErrorsCursor = LIST_PAGE_CURSORS.errors.use;

/** Shows an error in the panel (from outside React too). */
export const selectError = LIST_PAGE_CURSORS.errors.select;
