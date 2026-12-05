import { describe, expect, it } from 'vitest';
import { MockSkill } from '../../test/mocks/src/shared/skills.mock';
import { MockRichTextField } from '../../test/mocks/src/shared/rich-fields.mock';
import {
  skillListRows,
  scopeEdit,
  targetNote,
  targetsField,
} from '../skill-edit';

const field = MockRichTextField({ id: 'customfield_1', name: 'Test notes' });

describe('skillListRows', () => {
  it('lists skills on one issue, then the general ones under General', () => {
    const a = MockSkill({ id: 'a', scope: 'general' });
    const b = MockSkill({ id: 'b', scope: 'issue' });
    const c = MockSkill({ id: 'c', scope: 'issue' });
    const { shown, rows } = skillListRows([a, b, c]);
    expect(shown.map((skill) => skill.id)).toEqual(['b', 'c', 'a']);
    expect(
      rows.map((row) => (row.kind === 'skill' ? row.skill.id : row.title)),
    ).toEqual(['b', 'c', 'General', 'a']);
  });

  it('has no General heading with no general skill', () => {
    const { rows } = skillListRows([MockSkill({ scope: 'issue' })]);
    expect(rows.every((row) => row.kind === 'skill')).toBe(true);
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
