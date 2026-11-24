import { LIST_PAGE_CURSORS } from './listPageCursors';

/** Which capture the Captures page shows in its panel (its id). One per window. */
export const useCapturesCursor = LIST_PAGE_CURSORS.captures.use;

/** Shows a capture in the panel (from outside React too). */
export const selectCapture = LIST_PAGE_CURSORS.captures.select;
