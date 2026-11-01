import { describe, expect, it, vi } from 'vitest';
import type { RecipeTarget } from '../../../shared/recipes';
import { MockRecipe } from '../../../test/mocks/src/shared/recipes.mock';
import { MockRichTextField } from '../../../test/mocks/src/shared/rich-fields.mock';
import { MockRule } from '../../../test/mocks/src/shared/rules/model.mock';
import {
  recipeImportRows,
  recipeReadViews,
  recipeRowView,
  recipeTargetEntries,
  startCleanText,
} from '../recipesPageShape';
import { groupMatchLabel, whenDays } from '../ruleFormShape';
import { ruleImportRows, ruleRowView } from '../rulesPageShape';

describe('whenDays', () => {
  it('draws the week from Sunday, the rule’s days selected', () => {
    const days = whenDays([1]);
    expect(days).toHaveLength(7);
    expect(days[0]).toMatchObject({ letter: 'S', selected: false });
    expect(days[1]).toMatchObject({ letter: 'M', selected: true });
  });
});

describe('groupMatchLabel', () => {
  it('names a group by its match', () => {
    expect(groupMatchLabel('any')).toBe('Any of');
    expect(groupMatchLabel('all')).toBe('All of');
  });
});

describe('ruleRowView', () => {
  it('names the switch with its state', () => {
    const rule = MockRule({
      name: 'Mute',
      enabled: false,
      when: { kind: 'change' },
      event: { match: 'all', conditions: [] },
      if: { match: 'all', conditions: [] },
      then: [{ do: 'hide' }],
    });
    expect(ruleRowView(rule).switchLabel).toBe('Mute: off');
  });
});

describe('import rows', () => {
  it('ticks what’s chosen and flags statuses this site lacks', () => {
    const rule = MockRule({ id: 'r', name: 'Mute' });
    const rows = ruleImportRows(
      {
        fileName: 'rules.json',
        entries: [{ rule, state: 'new', unknownStatuses: ['QA'] }],
      },
      new Set(['r']),
    );
    expect(rows[0]).toMatchObject({ id: 'r', checked: true });
    expect(rows[0].detail).toContain('QA');
  });

  it('lists recipes the same way', () => {
    const recipe = MockRecipe({ id: 'r' });
    const rows = recipeImportRows(
      { fileName: 'recipes.json', entries: [{ recipe, state: 'unchanged' }] },
      new Set(),
    );
    expect(rows[0]).toMatchObject({ id: 'r', checked: false });
  });
});

describe('recipeRowView', () => {
  it('says where the result goes and what it reads', () => {
    const view = recipeRowView(
      MockRecipe({ reads: [], target: { kind: 'note' }, scope: 'general' }),
    );
    expect(view.reads).toBe('Its instructions only');
    expect(view.target.startsWith('→ ')).toBe(true);
    expect(view.builtIn).toBe(false);
  });
});

describe('recipeReadViews', () => {
  it('lists every read, those it has checked', () => {
    const reads = recipeReadViews(['code']);
    expect(reads.length).toBeGreaterThan(1);
    expect(reads.filter((r) => r.checked).map((r) => r.value)).toEqual([
      'code',
    ]);
  });
});

describe('startCleanText', () => {
  it('says the user’s own recipes stay', () => {
    expect(startCleanText()).toContain('Your own recipes stay.');
  });
});

describe('recipeTargetEntries', () => {
  const fields = [MockRichTextField({ id: 'customfield_1', name: 'Notes' })];
  const issueRecipe = {
    scope: 'issue' as const,
    target: { kind: 'comment' } as RecipeTarget,
  };

  it('gives a general recipe only its note', () => {
    const entries = recipeTargetEntries(
      { scope: 'general', target: { kind: 'note' } },
      fields,
      vi.fn(),
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ checked: true });
  });

  it('offers a site’s fields under Field, and none without them', () => {
    const entries = recipeTargetEntries(issueRecipe, fields, vi.fn());
    expect(entries[0]).toMatchObject({ checked: true });
    expect(entries[2]).toMatchObject({ label: 'Field', enabled: true });
    expect(recipeTargetEntries(issueRecipe, [], vi.fn())[2]).toMatchObject({
      enabled: false,
    });
  });

  it('picks a field by its id and name', async () => {
    const onPick = vi.fn();
    const entries = recipeTargetEntries(issueRecipe, fields, onPick);
    const field = entries[2];
    if (!('submenu' in field) || !field.submenu) throw new Error('no submenu');
    const [row] = await field.submenu();
    if (!('run' in row)) throw new Error('no row');
    void row.run();
    expect(onPick).toHaveBeenCalledWith({
      kind: 'field',
      fieldId: 'customfield_1',
      fieldName: 'Notes',
    });
  });
});
