import { describe, expect, it } from 'vitest';
import {
  appliedLabel,
  applyLabel,
  skillsPlaceOf,
  startCleanText,
  DEFAULT_SKILLS,
  parseSkillsFile,
  starterDetail,
} from '../skills';

describe('a draft’s target in words', () => {
  const field = {
    kind: 'field',
    fieldId: 'customfield_1',
    fieldName: 'Notes',
  } as const;

  it('says where Apply puts it, and where it went', () => {
    expect(applyLabel({ kind: 'comment' })).toBe('Post as comment');
    expect(applyLabel(field)).toBe('Save to Notes');
    expect(appliedLabel({ kind: 'description' })).toBe(
      'Saved as the description',
    );
    expect(applyLabel({ kind: 'note' })).toBe('');
  });
});

describe('skillsPlaceOf', () => {
  it('offers each side panel scope its skills', () => {
    expect(skillsPlaceOf({ kind: 'issue', key: 'A-1' })).toBe('issue');
    expect(skillsPlaceOf({ kind: 'epic', key: 'A-1' })).toBe('issue');
    expect(skillsPlaceOf({ kind: 'inboxItem', key: 'A-1', itemId: 'i' })).toBe(
      'inbox',
    );
    expect(skillsPlaceOf({ kind: 'rule', key: 'rule:r', ruleId: 'r' })).toBe(
      'general',
    );
  });

  it('offers a chat that tags an issue the issue’s skills once it’s asked', () => {
    // A chat made beside NW-118 has no scope of its own: the issue is its tag.
    expect(skillsPlaceOf(null, ['NW-118'])).toBe('issue');
    expect(skillsPlaceOf(null, [])).toBe('general');
    expect(
      skillsPlaceOf({ kind: 'inboxItem', key: 'A-1', itemId: 'i' }, ['A-1']),
    ).toBe('inbox');
  });
});

describe('starterDetail', () => {
  it('has its own line for a shipped starter', () => {
    expect(starterDetail('whats-blocked', 'ignored')).toBe(
      'Issues waiting on someone else, oldest first.',
    );
  });

  it('else takes the prompt’s first sentence, as plain text', () => {
    expect(
      starterDetail('mine', '## Goal\n\nList **every** [open](x) issue. Then…'),
    ).toBe('Goal List every open issue.');
  });
});

describe('startCleanText', () => {
  it('names the shipped skills, and that the user’s own stay', () => {
    expect(startCleanText()).toContain(' and ');
    expect(startCleanText()).toContain('Your own skills stay.');
  });
});

describe('a file exported while skills were recipes', () => {
  it('imports its recipes as skills', () => {
    const [skill] = DEFAULT_SKILLS;
    const file = JSON.stringify({
      app: 'relay',
      kind: 'recipes',
      recipes: [skill],
    });
    expect(parseSkillsFile(file).map((s) => s.id)).toEqual([skill.id]);
  });
});
