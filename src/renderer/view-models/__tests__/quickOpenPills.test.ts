import { describe, expect, it } from 'vitest';
import { MockPerson } from '../../../test/mocks/models.mock';
import {
  pickedPerson,
  pillDomId,
  pillGroups,
  pillKeyStep,
  togglePill,
  withPerson,
  type PillKeyPress,
  type PillState,
} from '../quickOpenPills';
import { NO_PILLS } from '../../../shared/issue-search';

const state = (overrides: Partial<PillState> = {}): PillState => ({
  pills: NO_PILLS,
  filter: 'all',
  ...overrides,
});

const ana = { value: 'ana', name: 'ana' };

const press = (key: string, modifiers: Partial<PillKeyPress> = {}) => ({
  key,
  shiftKey: false,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  ...modifiers,
});

describe('pillGroups', () => {
  it('groups where, who and which', () => {
    expect(pillGroups(state()).map((group) => group[0].id)).toEqual([
      'scope:comment',
      'person:by',
      'state:open',
    ]);
  });

  it('shows a person picked, with a way to take it off', () => {
    const pills = withPerson(NO_PILLS, 'by', { value: 'ana', name: 'Ana Pop' });
    expect(pillGroups(state({ pills }))[1][0]).toEqual({
      id: 'person:by',
      label: 'By Ana Pop',
      selected: true,
      removable: true,
    });
  });

  it('marks the tab filter', () => {
    const [, , which] = pillGroups(state({ filter: 'pinned' }));
    expect(which.find((pill) => pill.id === 'tabs:pinned')?.selected).toBe(
      true,
    );
  });
});

describe('pillDomId', () => {
  it('makes an id an element can have', () => {
    expect(pillDomId('person:by')).toBe('quick-open-pill-person-by');
  });
});

describe('withPerson', () => {
  it('sets a pill and takes it off', () => {
    const on = withPerson(NO_PILLS, 'by', ana);
    expect(on.people.by).toEqual(ana);
    expect(withPerson(on, 'by').people).toEqual({});
  });
});

describe('pickedPerson', () => {
  const person = MockPerson({ id: 'p1', name: 'Ana Pop' });

  it('reads nobody, you, or a name', () => {
    expect(pickedPerson(null, 'me1')).toEqual({
      value: 'none',
      name: 'nobody',
    });
    expect(pickedPerson(person, 'p1')).toEqual({ value: 'me', name: 'me' });
    expect(pickedPerson(person, 'me1')).toEqual({
      value: 'Ana Pop',
      name: 'Ana Pop',
    });
  });
});

describe('togglePill', () => {
  it('turns a scope on, swaps it, and turns it off', () => {
    const on = togglePill('scope:comment', state(), '') as { state: PillState };
    expect(on.state.pills.scope).toBe('comment');
    const swapped = togglePill('scope:summary', on.state, '') as {
      state: PillState;
    };
    expect(swapped.state.pills.scope).toBe('summary');
    const off = togglePill('scope:summary', swapped.state, '') as {
      state: PillState;
    };
    expect(off.state.pills.scope).toBeUndefined();
  });

  it('asks who with nothing typed', () => {
    expect(togglePill('person:by', state(), '')).toEqual({ choose: 'by' });
  });

  it('takes the words typed as who, leaving the rest in the field', () => {
    const outcome = togglePill('person:by', state(), 'ana is:open') as {
      state: PillState;
      query: string;
    };
    expect(outcome.state.pills.people.by).toEqual(ana);
    expect(outcome.query).toBe('is:open ');
  });

  it('empties the field when the words were all of it', () => {
    expect(togglePill('person:by', state(), 'ana')).toMatchObject({
      query: '',
    });
  });

  it('takes a person off without asking', () => {
    const pills = withPerson(NO_PILLS, 'by', ana);
    const outcome = togglePill('person:by', state({ pills }), 'typed');
    expect(outcome).toEqual({
      state: { filter: 'all', pills: NO_PILLS },
    });
  });

  it('flips Not done', () => {
    expect(togglePill('state:open', state(), '')).toMatchObject({
      state: { pills: { notDone: true } },
    });
  });

  it('switches the tab filter, and back to all', () => {
    expect(togglePill('tabs:open', state(), '')).toMatchObject({
      state: { filter: 'open' },
    });
    expect(
      togglePill('tabs:open', state({ filter: 'open' }), ''),
    ).toMatchObject({ state: { filter: 'all' } });
  });
});

describe('pillKeyStep', () => {
  const at = (cursor?: string, overrides: Partial<PillState> = {}) => ({
    cursor,
    state: state(overrides),
    query: '',
  });

  it('steps in with Tab, at the last with ⇧Tab', () => {
    expect(pillKeyStep(press('Tab'), at())).toEqual({
      kind: 'cursor',
      id: 'scope:comment',
    });
    expect(pillKeyStep(press('Tab', { shiftKey: true }), at())).toEqual({
      kind: 'cursor',
      id: 'tabs:pinned',
    });
  });

  it('leaves Tab with ⌘ alone', () => {
    expect(pillKeyStep(press('Tab', { metaKey: true }), at())).toEqual({
      kind: 'pass',
    });
  });

  it('takes the last pill off with ⌫ in an empty field', () => {
    const pills = withPerson(NO_PILLS, 'by', ana);
    expect(pillKeyStep(press('Backspace'), at(undefined, { pills }))).toEqual({
      kind: 'clear',
      state: state(),
    });
  });

  it('clears the tab filter once no pill is left', () => {
    expect(
      pillKeyStep(press('Backspace'), at(undefined, { filter: 'open' })),
    ).toEqual({ kind: 'clear', state: state() });
  });

  it('leaves ⌫ to the field with text in it, or nothing to clear', () => {
    expect(pillKeyStep(press('Backspace'), at())).toEqual({ kind: 'pass' });
    const typing = { ...at(undefined, { filter: 'open' }), query: 'a' };
    expect(pillKeyStep(press('Backspace'), typing)).toEqual({ kind: 'pass' });
  });

  it('moves with the arrows, wrapping round', () => {
    expect(pillKeyStep(press('ArrowRight'), at('scope:comment'))).toEqual({
      kind: 'cursor',
      id: 'scope:description',
    });
    expect(pillKeyStep(press('ArrowLeft'), at('scope:comment'))).toEqual({
      kind: 'cursor',
      id: 'tabs:pinned',
    });
  });

  it('toggles with ↵ or Space', () => {
    const toggle = { kind: 'toggle', id: 'tabs:open' };
    expect(pillKeyStep(press('Enter'), at('tabs:open'))).toEqual(toggle);
    expect(pillKeyStep(press(' '), at('tabs:open'))).toEqual(toggle);
  });

  it('removes with ⌫ only a pill that’s on', () => {
    expect(
      pillKeyStep(press('Delete'), at('tabs:open', { filter: 'open' })),
    ).toEqual({ kind: 'toggle', id: 'tabs:open' });
    expect(pillKeyStep(press('Delete'), at('tabs:open'))).toEqual({
      kind: 'stay',
    });
  });

  it('goes back to the results with ↓, Tab or Esc', () => {
    for (const key of ['ArrowDown', 'Tab', 'Escape']) {
      expect(pillKeyStep(press(key), at('tabs:open'))).toEqual({
        kind: 'leave',
      });
    }
  });

  it('goes back to the field on typing, the key typed there', () => {
    expect(pillKeyStep(press('a'), at('tabs:open'))).toEqual({
      kind: 'leave',
      typed: true,
    });
  });

  it('holds ↑ in the pills, and passes shortcuts through', () => {
    expect(pillKeyStep(press('ArrowUp'), at('tabs:open'))).toEqual({
      kind: 'stay',
    });
    expect(pillKeyStep(press('p', { metaKey: true }), at('tabs:open'))).toEqual(
      { kind: 'pass' },
    );
  });
});
