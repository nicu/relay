import { describe, expect, it } from 'vitest';
import { MockRecipe } from '../../test/mocks/src/shared/recipes.mock';
import { MockRichTextField } from '../../test/mocks/src/shared/rich-fields.mock';
import {
  matchesRecipesFilter,
  needsCodeEdit,
  readsText,
  recipeDeleteText,
  scopeEdit,
  targetNote,
  targetsField,
  toggledRead,
} from '../recipe-edit';

const field = MockRichTextField({ id: 'customfield_1', name: 'Test notes' });

describe('matchesRecipesFilter', () => {
  it('matches by scope, and everything under All', () => {
    const recipe = MockRecipe({ scope: 'issue' });
    expect(matchesRecipesFilter(recipe, 'all')).toBe(true);
    expect(matchesRecipesFilter(recipe, 'issue')).toBe(true);
    expect(matchesRecipesFilter(recipe, 'general')).toBe(false);
  });
});

describe('scopeEdit', () => {
  it('sends a general recipe to a note, needing no code', () => {
    expect(scopeEdit('general')).toEqual({
      scope: 'general',
      target: { kind: 'note' },
      needsCode: undefined,
    });
  });

  it('leaves the rest of a recipe on one issue alone', () => {
    expect(scopeEdit('issue')).toEqual({ scope: 'issue' });
  });
});

describe('toggledRead', () => {
  it('keeps reads in their fixed order', () => {
    expect(toggledRead(['code'], 'issue')).toEqual(['issue', 'code']);
  });

  it('takes one out', () => {
    expect(toggledRead(['issue', 'code'], 'code')).toEqual(['issue']);
  });
});

describe('needsCodeEdit', () => {
  it('reads code once it needs it', () => {
    expect(needsCodeEdit(['issue'], true).reads).toEqual(['issue', 'code']);
    expect(needsCodeEdit(['code'], true).reads).toEqual(['code']);
  });

  it('keeps the reads when it stops needing code', () => {
    expect(needsCodeEdit(['code'], false)).toEqual({ needsCode: undefined });
  });
});

describe('targetNote', () => {
  it('says what a general recipe does', () => {
    expect(
      targetNote({ scope: 'general', target: { kind: 'note' } }),
    ).toContain('general recipe');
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

  it('says how a default comes back', () => {
    expect(recipeDeleteText({ name: 'Notes', builtIn: 'notes' })).toContain(
      'Restore defaults',
    );
    expect(recipeDeleteText({ name: 'Notes' })).toContain('conversations stay');
  });
});
