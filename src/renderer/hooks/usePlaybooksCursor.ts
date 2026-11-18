import { createEditorCursor } from './editorCursor';

const playbooks = createEditorCursor();

/** Which playbook is open on the Playbooks page. One per window. */
export const usePlaybooksCursor = playbooks.use;

/** Opens a playbook in the editor (from outside React too). */
export const selectPlaybook = playbooks.select;
