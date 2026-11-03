import { afterEach, describe, expect, it } from 'vitest';
import { MockRecipe } from '../../../test/mocks/src/shared/recipes.mock';
import {
  clearRecipeDraft,
  editRecipeDraft,
  recipeDraft,
  stepRecipeDraft,
} from '../useRecipeDrafts';

const saved = MockRecipe({ id: 'recipe-1', name: 'Summary' });

describe('recipe drafts', () => {
  afterEach(() => clearRecipeDraft(saved.id));

  it('keeps an edit unsaved until it is cleared', () => {
    expect(recipeDraft(saved)).toBeUndefined();
    editRecipeDraft(saved.id, { ...saved, name: 'Short summary' });
    expect(recipeDraft(saved)?.name).toBe('Short summary');
    clearRecipeDraft(saved.id);
    expect(recipeDraft(saved)).toBeUndefined();
  });

  it('is not unsaved once it matches the saved recipe again', () => {
    editRecipeDraft(saved.id, { ...saved, name: 'Short summary' });
    editRecipeDraft(saved.id, { ...saved });
    expect(recipeDraft(saved)).toBeUndefined();
  });

  it('steps back and forward through its edits, typing as one step', () => {
    editRecipeDraft(saved.id, { ...saved, name: 'S' }, true);
    editRecipeDraft(saved.id, { ...saved, name: 'Sh' }, true);
    editRecipeDraft(saved.id, { ...saved, name: 'Sh', icon: 'bug' });

    expect(stepRecipeDraft(saved.id, 'undo')).toBe(true);
    expect(recipeDraft(saved)?.name).toBe('Sh');
    expect(recipeDraft(saved)?.icon).toBe(saved.icon);
    expect(stepRecipeDraft(saved.id, 'undo')).toBe(true);
    expect(recipeDraft(saved)).toBeUndefined();
    expect(stepRecipeDraft(saved.id, 'undo')).toBe(false);

    expect(stepRecipeDraft(saved.id, 'redo')).toBe(true);
    expect(recipeDraft(saved)?.name).toBe('Sh');
  });

  it('keeps each recipe its own draft', () => {
    const other = MockRecipe({ id: 'recipe-2', name: 'Edge cases' });
    editRecipeDraft(saved.id, { ...saved, name: 'Short summary' });
    expect(recipeDraft(other)).toBeUndefined();
    expect(stepRecipeDraft(other.id, 'undo')).toBe(false);
  });
});
