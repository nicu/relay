// Playbooks (docs/plans/playbooks.md › Playbooks): the account's list, kept
// in its settings, changed locally and undone by putting the list back as
// it was. Nothing reaches Jira.

import type { MutationName, MutationParams } from '../../shared/data/mutations';
import { plural } from '../../shared/format';
import { importedPlaybooks } from '../../shared/playbooks-file';
import {
  playbookProblem,
  STARTER_PLAYBOOKS,
  type Playbook,
} from '../../shared/playbooks';
import type { MutationImpl } from './mutations';
import type { UndoPlan } from './undo';

type PlaybookMutationName = Extract<MutationName, `playbook${string}`>;

export type PlaybookMutations = {
  [M in PlaybookMutationName]: MutationImpl<MutationParams<M>>;
};

export function createPlaybookMutations(deps: {
  /** The stored list; none: the starters. */
  read: () => Playbook[] | undefined;
  write: (playbooks: Playbook[]) => void;
}): PlaybookMutations {
  const all = () => deps.read() ?? [...STARTER_PLAYBOOKS];

  /** The list after `change`, and undo putting back the list before it. */
  const plan = (
    after: Playbook[] | null,
    words: { label: string; done: string },
  ): UndoPlan | null =>
    after && {
      ...words,
      capture: () => {
        const before = all();
        return () => deps.write(before);
      },
      apply: () => deps.write(after),
    };

  const saved = ({ playbook }: MutationParams<'playbookSave'>) => {
    const name = playbook.name.trim();
    const list = all();
    const next = list.some((one) => one.id === playbook.id)
      ? list.map((one) =>
          one.id === playbook.id ? { ...playbook, name } : one,
        )
      : [...list, { ...playbook, name }];
    const problem = playbookProblem({ ...playbook, name }, next);
    if (problem) throw new Error(problem);
    return next;
  };

  const deleted = ({ id }: MutationParams<'playbookDelete'>) => {
    const list = all();
    if (!list.some((one) => one.id === id)) return null;
    // Another playbook running it loses that step, not the whole list.
    return list
      .filter((one) => one.id !== id)
      .map((one) => ({
        ...one,
        steps: one.steps.filter(
          (step) => step.action.kind !== 'playbook' || step.action.id !== id,
        ),
      }));
  };

  const reordered = ({ ids }: MutationParams<'playbookReorder'>) => {
    const list = all();
    const byId = new Map(list.map((one) => [one.id, one]));
    const next = [
      ...ids.flatMap((id) => byId.get(id) ?? []),
      ...list.filter((one) => !ids.includes(one.id)),
    ];
    return next.every((one, index) => one.id === list[index]?.id) ? null : next;
  };

  const imported = ({ playbooks, ids }: MutationParams<'playbooksImport'>) => {
    const next = importedPlaybooks(all(), playbooks, ids);
    if (!next) return null;
    // Checked as saving each would be: none may run itself.
    for (const one of next) {
      const problem = playbookProblem(one, next);
      if (problem) throw new Error(`“${one.name}”: ${problem}`);
    }
    return next;
  };

  const nameOf = (id: string) =>
    all().find((one) => one.id === id)?.name ?? 'playbook';

  return {
    playbookSave: {
      run: (params) => deps.write(saved(params)),
      undoable: (params) => {
        const exists = all().some((one) => one.id === params.playbook.id);
        const name = params.playbook.name.trim();
        return plan(saved(params), {
          label: `${exists ? 'Save' : 'Create'} playbook “${name}”`,
          done: `${exists ? 'Saved' : 'Created'} playbook “${name}”`,
        });
      },
    },
    playbookDelete: {
      run: (params) => {
        const next = deleted(params);
        if (next) deps.write(next);
      },
      undoable: (params) => {
        const name = nameOf(params.id);
        return plan(deleted(params), {
          label: `Delete playbook “${name}”`,
          done: `Deleted playbook “${name}”`,
        });
      },
    },
    playbooksImport: {
      run: (params) => {
        const next = imported(params);
        if (next) deps.write(next);
      },
      undoable: (params) => {
        const what = plural(
          params.ids?.length ?? params.playbooks.length,
          'playbook',
        );
        return plan(imported(params), {
          label: `Import ${what}`,
          done: `Imported ${what}`,
        });
      },
    },
    playbookReorder: {
      run: (params) => {
        const next = reordered(params);
        if (next) deps.write(next);
      },
      undoable: (params) =>
        plan(reordered(params), {
          label: 'Reorder playbooks',
          done: 'Reordered playbooks',
        }),
    },
  };
}
