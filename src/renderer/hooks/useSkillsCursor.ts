import { LIST_PAGE_CURSORS } from './listPageCursors';

/** Which skill is open on Assistant › Skills. One per window. */
export const useSkillsCursor = LIST_PAGE_CURSORS.skills.use;

/** Opens a skill in the editor (from outside React too). */
export const selectSkill = LIST_PAGE_CURSORS.skills.select;
