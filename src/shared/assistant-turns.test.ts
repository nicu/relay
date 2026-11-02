import { describe, expect, it } from 'vitest';
import {
  fieldTarget,
  recipeReadsCode,
  sameOrigin,
  scopeTitle,
  stepLimit,
  titleFrom,
  withoutCode,
  writesTo,
} from './assistant-turns';
import type { Recipe } from './recipes';
import { MockRecipe } from '../test/mocks/src/shared/recipes.mock';

describe('a chat’s title', () => {
  it('is the first words, flat and cut', () => {
    expect(titleFrom('  a\n  b ')).toBe('a b');
    expect(titleFrom('x'.repeat(61))).toBe(`${'x'.repeat(60)}…`);
  });

  it('comes from the scope', () => {
    expect(scopeTitle(undefined)).toBe('New conversation');
    expect(scopeTitle({ kind: 'issues', keys: ['A-1', 'A-2'] })).toBe(
      'Issues A-1, A-2',
    );
    expect(scopeTitle({ kind: 'myWork', since: 'week' })).toBe(
      'My work · This week',
    );
    expect(scopeTitle({ kind: 'epic', key: 'A-1' })).toBe('Epic A-1');
  });
});

describe('what writes to a field', () => {
  const field = {
    kind: 'field',
    fieldId: 'customfield_1',
    fieldName: 'Notes',
  } as const;

  it('matches the description or the field’s id', () => {
    expect(writesTo({ kind: 'description' }, 'description')).toBe(true);
    expect(writesTo(field, 'customfield_1')).toBe(true);
    expect(writesTo(field, 'customfield_2')).toBe(false);
    expect(writesTo({ kind: 'comment' }, 'description')).toBe(false);
  });

  it('finds the target on the issue’s fields', () => {
    const fields = [{ id: 'customfield_1', name: 'Notes' }] as const;
    expect(fieldTarget('description', [])).toEqual({ kind: 'description' });
    expect(fieldTarget('customfield_1', fields)).toEqual(field);
    expect(fieldTarget('customfield_2', fields)).toBeNull();
  });
});

describe('reading code', () => {
  it('holds for a recipe that reads it or needs it', () => {
    const recipe = (more: Partial<Recipe>) =>
      MockRecipe({ reads: [], ...more });
    expect(recipeReadsCode(recipe({ reads: ['code'] }))).toBe(true);
    expect(recipeReadsCode(recipe({ needsCode: true }))).toBe(true);
    expect(recipeReadsCode(recipe({ reads: ['issue'] }))).toBe(false);
  });

  it('knows an empty pick means without code', () => {
    expect(withoutCode([])).toBe(true);
    expect(withoutCode(['web'])).toBe(false);
    expect(withoutCode('auto')).toBe(false);
  });

  it('gives a recipe the most steps, a question with no code the fewest', () => {
    expect(stepLimit(true, false)).toBe(12);
    expect(stepLimit(false, true)).toBe(8);
    expect(stepLimit(false, false)).toBe(5);
  });
});

describe('the same asker', () => {
  it('is the user, or one rule whichever way it asked', () => {
    const rule = (ruleId: string) => ({ kind: 'rule', ruleId }) as const;
    expect(sameOrigin({ kind: 'app' }, { kind: 'app' })).toBe(true);
    expect(sameOrigin(rule('a'), rule('a'))).toBe(true);
    expect(sameOrigin(rule('a'), rule('b'))).toBe(false);
    expect(sameOrigin({ kind: 'app' }, rule('a'))).toBe(false);
    expect(sameOrigin(rule('a'), { kind: 'schedule', ruleId: 'a' })).toBe(
      false,
    );
  });
});
