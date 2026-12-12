// Rule mutations, by registry name. Rules are local data: no outbox. Rule
// changes apply to events from now on; stored changes move only when the
// user answers the stored-changes question (`apply`, docs/rules.md › Saving:
// stored changes). List changes (create, toggle, delete, reorder, duplicate,
// import, reset, replace status) are undoable by restoring the whole list,
// with the levels `apply` changed in the same step. `rulesResort` (Re-check
// Inbox) is undoable by restoring the levels of the events it changed.

import type { MutationName, MutationParams } from '../../shared/data/mutations';
import type { Rule } from '../../shared/rules/model';
import type { RulesRepository } from '../db/rules';
import type { StatusRepository } from '../db/statuses';
import {
  created,
  deleted,
  duplicated,
  imported,
  reordered,
  replacedStatus,
  saved,
  toggled,
} from '../rules/list-edits';
import type { RulesService } from '../rules/service';
import type { MutationImpl } from './mutations';
import type { Revert, UndoPlan } from './undo';
import { plural } from '../../shared/format';

type RuleMutationName = Extract<
  MutationName,
  | 'ruleCreate'
  | 'ruleSave'
  | 'ruleDelete'
  | 'ruleToggle'
  | 'ruleReorder'
  | 'ruleDuplicate'
  | 'ruleReset'
  | 'rulesImport'
  | 'ruleReplaceStatus'
  | 'rulesResort'
  | 'ruleAskDismiss'
>;

export type RuleMutations = {
  [M in RuleMutationName]: MutationImpl<MutationParams<M>>;
};

interface RuleDeps {
  rules: RulesRepository;
  statuses: StatusRepository;
  service: RulesService;
}

/** How a list change is stored and undone. */
function listSteps({ rules: repo, service }: RuleDeps) {
  /** Rewrites the whole list, then re-checks state rules against it. */
  const write = (list: Rule[]) => {
    repo.replaceAll(list);
    service.recheckState();
  };

  const plan = (
    label: string,
    done: string,
    next: () => Rule[] | null,
    /** The rule to select after an undo (one that's still there). */
    select?: string,
  ): UndoPlan | null => {
    const target = next();
    if (!target) return null;
    return {
      label,
      done,
      afterUndo: select
        ? { id: 'automation.edit', params: { kind: 'rule', id: select } }
        : undefined,
      capture: () => {
        const before = repo.list();
        return () => write(before);
      },
      apply: () => write(target),
    };
  };

  /** Every event's level now; the revert puts back the ones that changed. */
  const snapshotLevels = (): Revert => {
    const before = repo.levels();
    return () => {
      const after = repo.levels();
      repo.removeLevels([...after.keys()].filter((id) => !before.has(id)));
      repo.setLevels(
        [...before.values()].filter((level) => {
          const now = after.get(level.eventId);
          return (
            !now ||
            now.level !== level.level ||
            now.ruleIds.join() !== level.ruleIds.join()
          );
        }),
        Date.now(),
      );
    };
  };

  /** A list change applied to stored events too: one step puts both back. */
  const withResort = (step: UndoPlan): UndoPlan => ({
    ...step,
    capture: () => {
      const list = step.capture();
      const levels = snapshotLevels();
      return () => {
        list();
        levels();
      };
    },
    apply: () => {
      step.apply();
      service.resort();
    },
  });

  return { write, plan, withResort };
}

/** Re-check Inbox's undo: the changes as decided now, so a redo writes the same ones. */
function resortStep(
  { rules: repo, service }: RuleDeps,
  skip?: readonly string[],
): UndoPlan | null {
  const { changes } = service.resortPlan(undefined, skip);
  if (changes.length === 0) return null;
  const ids = changes.map((c) => c.eventId);
  return {
    label: 'Re-check Inbox',
    done: 'Re-checked Inbox',
    capture: () => {
      const levels = repo.levels();
      const before = ids.flatMap((id) => levels.get(id) ?? []);
      const absent = ids.filter((id) => !levels.has(id));
      return () => {
        repo.setLevels(before, Date.now());
        repo.removeLevels(absent);
      };
    },
    apply: () => repo.setLevels(changes, Date.now()),
  };
}

export function createRuleMutations(deps: RuleDeps): RuleMutations {
  const { rules: repo, service } = deps;
  const { write, plan, withResort } = listSteps(deps);

  const named = (ids: string[]) => {
    if (ids.length !== 1) return `${ids.length} rules`;
    const rule = repo.list().find((r) => r.id === ids[0]);
    return rule ? `“${rule.name}”` : '1 rule';
  };

  const reset = (id: string) => {
    const list = repo.list();
    const index = list.findIndex((r) => r.id === id);
    const original = index >= 0 ? service.resetBuiltIn(list[index]) : null;
    if (!original) return null;
    list[index] = original;
    return list;
  };

  const importedList = (params: MutationParams<'rulesImport'>) =>
    imported(repo.list(), params, deps.statuses.all());

  const run = (target: Rule[] | null) => {
    if (target) write(target);
  };

  return {
    ruleCreate: {
      run: (params) => {
        const target = created(repo.list(), params.rule);
        if (!target) return;
        write(target);
        if (params.apply) service.resort();
      },
      undoable: (params) => {
        const step = plan(
          `Add “${params.rule.name}”`,
          `Added “${params.rule.name}”`,
          () => created(repo.list(), params.rule),
        );
        return step && params.apply ? withResort(step) : step;
      },
    },
    ruleSave: {
      run: (params) => {
        const target = saved(repo.list(), params.rule);
        if (!target) return;
        write(target);
        if (params.apply) service.resort();
      },
      undoable: (params) => {
        const step = plan(
          `Save “${params.rule.name}”`,
          `Saved “${params.rule.name}”`,
          () => saved(repo.list(), params.rule),
          params.rule.id,
        );
        return step && params.apply ? withResort(step) : step;
      },
    },
    ruleDelete: {
      run: ({ ids }) => run(deleted(repo.list(), ids)),
      undoable: ({ ids }) =>
        plan(
          `Delete ${named(ids)}`,
          `Deleted ${named(ids)}`,
          () => deleted(repo.list(), ids),
          ids[0],
        ),
    },
    ruleToggle: {
      run: ({ ids, enabled }) => run(toggled(repo.list(), ids, enabled)),
      undoable: ({ ids, enabled }) =>
        plan(
          `Turn ${named(ids)} ${enabled === false ? 'off' : enabled ? 'on' : 'on / off'}`,
          `Turned ${named(ids)} ${enabled === false ? 'off' : enabled ? 'on' : 'on / off'}`,
          () => toggled(repo.list(), ids, enabled),
          ids[0],
        ),
    },
    ruleReorder: {
      run: ({ ids }) => run(reordered(repo.list(), ids)),
      undoable: ({ ids }) =>
        plan('Reorder rules', 'Reordered rules', () =>
          reordered(repo.list(), ids),
        ),
    },
    ruleDuplicate: {
      run: ({ id, newId }) => run(duplicated(repo.list(), id, newId)),
      undoable: ({ id, newId }) =>
        plan(
          `Duplicate ${named([id])}`,
          `Duplicated ${named([id])}`,
          () => duplicated(repo.list(), id, newId),
          id,
        ),
    },
    ruleReset: {
      run: ({ id }) => run(reset(id)),
      undoable: ({ id }) =>
        plan(
          `Reset ${named([id])}`,
          `Reset ${named([id])}`,
          () => reset(id),
          id,
        ),
    },
    rulesImport: {
      run: (params) => run(importedList(params)),
      undoable: (params) => {
        const count = params.ids?.length ?? params.rules.length;
        const what = `${plural(count, 'rule')}`;
        return plan(`Import ${what}`, `Imported ${what}`, () =>
          importedList(params),
        );
      },
    },
    ruleReplaceStatus: {
      run: (params) => run(replacedStatus(repo.list(), params)),
      undoable: (params) =>
        plan(
          `Change ${params.from.name} to ${params.to.name}`,
          `Changed ${params.from.name} to ${params.to.name}`,
          () => replacedStatus(repo.list(), params),
        ),
    },
    rulesResort: {
      run: ({ skip }) => service.resort(skip),
      undoable: ({ skip }) => resortStep(deps, skip),
    },
    ruleAskDismiss: {
      run: ({ id }) => {
        if (repo.ask(id)?.resolvedAt === null) repo.resolveAsk(id, Date.now());
      },
      undoable: ({ id }) => {
        const ask = repo.ask(id);
        if (!ask || ask.resolvedAt !== null) return null;
        return {
          label: 'Dismiss the rule’s change',
          done: 'Dismissed the rule’s change',
          afterUndo: { id: 'changes.review', params: { id } },
          capture: () => () => repo.reopenAsk(id),
          apply: () => repo.resolveAsk(id, Date.now()),
        };
      },
    },
  };
}
