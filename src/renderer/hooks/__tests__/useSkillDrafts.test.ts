import { afterEach, describe, expect, it } from 'vitest';
import { MockSkill } from '../../../test/mocks/src/shared/skills.mock';
import {
  clearSkillDraft,
  editSkillDraft,
  skillDraft,
  stepSkillDraft,
} from '../useSkillDrafts';

const saved = MockSkill({ id: 'skill-1', name: 'Summary' });

describe('skill drafts', () => {
  afterEach(() => clearSkillDraft(saved.id));

  it('keeps an edit unsaved until it is cleared', () => {
    expect(skillDraft(saved)).toBeUndefined();
    editSkillDraft(saved.id, { ...saved, name: 'Short summary' });
    expect(skillDraft(saved)?.name).toBe('Short summary');
    clearSkillDraft(saved.id);
    expect(skillDraft(saved)).toBeUndefined();
  });

  it('is not unsaved once it matches the saved skill again', () => {
    editSkillDraft(saved.id, { ...saved, name: 'Short summary' });
    editSkillDraft(saved.id, { ...saved });
    expect(skillDraft(saved)).toBeUndefined();
  });

  it('steps back and forward through its edits, typing as one step', () => {
    editSkillDraft(saved.id, { ...saved, name: 'S' }, true);
    editSkillDraft(saved.id, { ...saved, name: 'Sh' }, true);
    editSkillDraft(saved.id, { ...saved, name: 'Sh', icon: 'bug' });

    expect(stepSkillDraft(saved.id, 'undo')).toBe(true);
    expect(skillDraft(saved)?.name).toBe('Sh');
    expect(skillDraft(saved)?.icon).toBe(saved.icon);
    expect(stepSkillDraft(saved.id, 'undo')).toBe(true);
    expect(skillDraft(saved)).toBeUndefined();
    expect(stepSkillDraft(saved.id, 'undo')).toBe(false);

    expect(stepSkillDraft(saved.id, 'redo')).toBe(true);
    expect(skillDraft(saved)?.name).toBe('Sh');
  });

  it('keeps each skill its own draft', () => {
    const other = MockSkill({ id: 'skill-2', name: 'Edge cases' });
    editSkillDraft(saved.id, { ...saved, name: 'Short summary' });
    expect(skillDraft(other)).toBeUndefined();
    expect(stepSkillDraft(other.id, 'undo')).toBe(false);
  });
});
