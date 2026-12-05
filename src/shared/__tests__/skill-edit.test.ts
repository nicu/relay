import { describe, expect, it } from 'vitest';
import { MockSkill } from '../../test/mocks/src/shared/skills.mock';
import { MockRichTextField } from '../../test/mocks/src/shared/rich-fields.mock';
import {
  matchesSkillsFilter,
  readsText,
  scopeEdit,
  targetNote,
  targetsField,
} from '../skill-edit';

const field = MockRichTextField({ id: 'customfield_1', name: 'Test notes' });

describe('matchesSkillsFilter', () => {
  it('matches by scope, and everything under All', () => {
    const skill = MockSkill({ scope: 'issue' });
    expect(matchesSkillsFilter(skill, 'all')).toBe(true);
    expect(matchesSkillsFilter(skill, 'issue')).toBe(true);
    expect(matchesSkillsFilter(skill, 'general')).toBe(false);
  });
});

describe('scopeEdit', () => {
  it('sends a general skill to a note, needing no code', () => {
    expect(scopeEdit('general')).toEqual({
      scope: 'general',
      target: { kind: 'note' },
      needsCode: undefined,
    });
  });

  it('leaves the rest of a skill on one issue alone', () => {
    expect(scopeEdit('issue')).toEqual({ scope: 'issue' });
  });
});

describe('targetNote', () => {
  it('says what a general skill does', () => {
    expect(
      targetNote({ scope: 'general', target: { kind: 'note' } }),
    ).toContain('general skill');
  });

  it('warns only when the result is a draft for Jira', () => {
    expect(targetNote({ scope: 'issue', target: { kind: 'note' } })).toBe(
      undefined,
    );
    expect(targetNote({ scope: 'issue', target: { kind: 'comment' } })).toBe(
      'A draft to review: nothing reaches Jira until you post or save it.',
    );
  });
});

describe('targetsField', () => {
  it('matches by id, or by name for a default', () => {
    expect(
      targetsField(
        { kind: 'field', fieldId: field.id, fieldName: 'Old' },
        field,
      ),
    ).toBe(true);
    expect(
      targetsField({ kind: 'namedField', fieldName: 'test NOTES' }, field),
    ).toBe(true);
    expect(targetsField({ kind: 'comment' }, field)).toBe(false);
  });
});

describe('sentences', () => {
  it('says what a row reads', () => {
    expect(readsText(['issue', 'comments'])).toBe('The issue, Comments');
    expect(readsText([])).toBe('Its instructions only');
  });
});
