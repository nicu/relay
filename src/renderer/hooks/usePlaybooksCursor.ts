import { LIST_PAGE_CURSORS } from './listPageCursors';

/** Which playbook is open on the Playbooks page. One per window. */
export const usePlaybooksCursor = LIST_PAGE_CURSORS.playbooks.use;

/** Opens a playbook in the editor (from outside React too). */
export const selectPlaybook = LIST_PAGE_CURSORS.playbooks.select;
