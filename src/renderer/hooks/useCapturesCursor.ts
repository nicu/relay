import { createEditorCursor } from './editorCursor';

const captures = createEditorCursor();

/** Which capture the Captures page shows in its panel (its id). One per window. */
export const useCapturesCursor = captures.use;

/** Shows a capture in the panel (from outside React too). */
export const selectCapture = captures.select;
