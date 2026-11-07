import { createEditorCursor } from './editorCursor';

const skills = createEditorCursor();

/** Which skill is open on Assistant › Skills. One per window. */
export const useSkillsCursor = skills.use;

/** Opens a skill in the editor (from outside React too). */
export const selectSkill = skills.select;
