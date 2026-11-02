import { describe, expect, it } from 'vitest';
import {
  appliedLabel,
  applyLabel,
  recipesPlaceOf,
  startCleanText,
  starterDetail,
} from '../recipes';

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

describe('recipesPlaceOf', () => {
  it('offers each side panel scope its recipes', () => {
    expect(recipesPlaceOf({ kind: 'issue', key: 'A-1' })).toBe('issue');
    expect(recipesPlaceOf({ kind: 'epic', key: 'A-1' })).toBe('issue');
    expect(recipesPlaceOf({ kind: 'inboxItem', key: 'A-1', itemId: 'i' })).toBe(
      'inbox',
    );
    expect(recipesPlaceOf({ kind: 'rule', key: 'rule:r', ruleId: 'r' })).toBe(
      'general',
    );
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
  it('names the shipped recipes, and that the user’s own stay', () => {
    expect(startCleanText()).toContain(' and ');
    expect(startCleanText()).toContain('Your own recipes stay.');
  });
});
