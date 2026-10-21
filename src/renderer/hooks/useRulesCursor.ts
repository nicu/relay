import { createEditorCursor } from './editorCursor';

const rules = createEditorCursor();

/** Which rule is open on the Rules page. One per window. */
export const useRulesCursor = rules.use;

/** Opens a rule in the editor (from outside React too). */
export const selectRule = rules.select;
