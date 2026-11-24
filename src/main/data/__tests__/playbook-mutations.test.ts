// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { STARTER_PLAYBOOKS, type Playbook } from '../../../shared/playbooks';
import { createPlaybookMutations } from '../playbook-mutations';

// Playbooks' edits (docs/plans/playbooks.md › Playbooks): local, undone by
// putting the list back as it was.

function setup() {
  let stored: Playbook[] | undefined;
  const mutations = createPlaybookMutations({
    read: () => stored,
    write: (playbooks) => (stored = playbooks),
  });
  /** As a window runs it: its undo captured, then applied. */
  const apply = <P>(impl: { undoable?: (p: P) => unknown }, params: P) => {
    const plan = impl.undoable?.(params) as {
      done: string;
      capture: () => () => void;
      apply: () => void;
    };
    const undo = plan.capture();
    plan.apply();
    return { done: plan.done, undo };
  };
  return { mutations, apply, list: () => stored ?? STARTER_PLAYBOOKS };
}

const handBack: Playbook = {
  id: 'hand-back',
  name: 'Hand back',
  steps: [{ id: 's1', action: { kind: 'playbook', id: 'ready-for-review' } }],
};

describe('playbook mutations', () => {
  it('creates and saves, an undo step each', () => {
    const { mutations, apply, list } = setup();
    const created = apply(mutations.playbookSave, { playbook: handBack });
    expect(created.done).toBe('Created playbook “Hand back”');
    expect(list().map((one) => one.id)).toEqual([
      'start-work',
      'ready-for-review',
      'done',
      'hand-back',
    ]);
    const saved = apply(mutations.playbookSave, {
      playbook: { ...handBack, name: '  Hand it back ' },
    });
    expect(saved.done).toBe('Saved playbook “Hand it back”');
    saved.undo();
    expect(list().at(-1)?.name).toBe('Hand back');
  });

  it('refuses one that would run itself', () => {
    const { mutations } = setup();
    expect(() =>
      mutations.playbookSave.run({
        playbook: {
          id: 'loop',
          name: 'Loop',
          steps: [{ id: 's1', action: { kind: 'playbook', id: 'loop' } }],
        },
      }),
    ).toThrow(/runs itself/);
  });

  it('deletes, taking it out of those that ran it; undo puts both back', () => {
    const { mutations, apply, list } = setup();
    mutations.playbookSave.run({ playbook: handBack });
    const { undo } = apply(mutations.playbookDelete, {
      id: 'ready-for-review',
    });
    expect(list().map((one) => one.id)).toEqual([
      'start-work',
      'done',
      'hand-back',
    ]);
    expect(list().find((one) => one.id === 'hand-back')?.steps).toEqual([]);
    undo();
    expect(list().find((one) => one.id === 'hand-back')?.steps).toHaveLength(1);
  });

  it('reorders', () => {
    const { mutations, list } = setup();
    mutations.playbookReorder.run({ ids: ['done', 'start-work'] });
    expect(list().map((one) => one.id)).toEqual([
      'done',
      'start-work',
      'ready-for-review',
    ]);
    expect(mutations.playbookReorder.undoable?.({ ids: ['done'] })).toBeNull();
  });

  it('imports the chosen playbooks of a file, one undo step', () => {
    const { mutations, apply, list } = setup();
    const renamed = { ...STARTER_PLAYBOOKS[0], name: 'Start it' };
    const imported = apply(mutations.playbooksImport, {
      playbooks: [renamed, handBack, { ...handBack, id: 'left-out' }],
      ids: [renamed.id, handBack.id],
    });
    expect(imported.done).toBe('Imported 2 playbooks');
    expect(list().map((one) => [one.id, one.name])).toEqual([
      ['start-work', 'Start it'],
      ['ready-for-review', 'Ready for review'],
      ['done', 'Done'],
      ['hand-back', 'Hand back'],
    ]);
    imported.undo();
    expect(list()).toEqual(STARTER_PLAYBOOKS);
  });

  it('refuses an import that would run itself, and records nothing when nothing is chosen', () => {
    const { mutations } = setup();
    const loop: Playbook = {
      id: 'loop',
      name: 'Loop',
      steps: [{ id: 's1', action: { kind: 'playbook', id: 'loop' } }],
    };
    expect(() => mutations.playbooksImport.run({ playbooks: [loop] })).toThrow(
      /runs itself/,
    );
    expect(
      mutations.playbooksImport.undoable?.({ playbooks: [loop], ids: [] }),
    ).toBe(null);
  });
});
