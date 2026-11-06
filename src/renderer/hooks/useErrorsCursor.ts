import { createEditorCursor } from './editorCursor';

const errors = createEditorCursor();

/** Which error the Errors page shows in its panel (its id). One per window. */
export const useErrorsCursor = errors.use;

/** Shows an error in the panel (from outside React too). */
export const selectError = errors.select;
