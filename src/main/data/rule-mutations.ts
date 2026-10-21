// Rule mutations, by registry name. Rules are local data: no outbox. Rule
// changes apply to events from now on; stored changes move only when the
// user answers the stored-changes question (`apply`, docs/rules.md › Saving:
// stored changes). List changes (create, toggle, delete, reorder, duplicate,
// import, reset, replace status) are undoable by restoring the whole list,
// with the levels `apply` changed in the same step. `rulesResort` (Re-check
// Inbox) is undoable by restoring the levels of the events it changed.

import type { MutationName, MutationParams } from '../../shared/data/mutations';
import {
  FIELDS,
  isGroup,
  sameStatus,
  type Condition,
  type Rule,
  type StatusRef,
} from '../../shared/rules/model';
import type { RulesRepository } from '../db/rules';
import type { StatusRepository } from '../db/statuses';
import type { RulesService } from '../rules/service';
import type { MutationImpl } from './mutations';
import type { Revert, UndoPlan } from './undo';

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
>;

export type RuleMutations = {
  [M in RuleMutationName]: MutationImpl<MutationParams<M>>;
};

/** Every status ref in a rule, rewritten by `map` (null keeps it). */
function mapStatuses(
  rule: Rule,
  map: (status: StatusRef) => StatusRef | null,
): Rule {
  const row = (condition: Condition): Condition => {
    if (isGroup(condition)) {
      return {
        ...condition,
        conditions: condition.conditions.map((r) => row(r) as typeof r),
      };
    }
    if (
      FIELDS[condition.field].kind !== 'status' ||
      !Array.isArray(condition.value)
    ) {
      return condition;
    }
    return {
      ...condition,
      value: (condition.value as StatusRef[]).map((s) => map(s) ?? s),
    };
  };
  return {
    ...rule,
    event: { ...rule.event, conditions: rule.event.conditions.map(row) },
    if: { ...rule.if, conditions: rule.if.conditions.map(row) },
    then: rule.then.map((action) =>
      action.do === 'transition' && action.to
        ? { ...action, to: map(action.to) ?? action.to }
        : action,
    ),
  };
}

export function createRuleMutations(deps: {
  rules: RulesRepository;
  statuses: StatusRepository;
  service: RulesService;
}): RuleMutations {
  const { rules: repo, service } = deps;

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
        ? { id: 'rules.edit', params: { id: select } }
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

  const named = (ids: string[]) => {
    if (ids.length !== 1) return `${ids.length} rules`;
    const rule = repo.list().find((r) => r.id === ids[0]);
    return rule ? `“${rule.name}”` : '1 rule';
  };

  const created = ({ rule }: MutationParams<'ruleCreate'>) => {
    const list = repo.list();
    if (list.some((r) => r.id === rule.id)) return null;
    return [rule, ...list];
  };

  // Update only: saving a rule that was deleted meanwhile must not bring it
  // back. The list's switch owns `enabled` (and when it ended), so the
  // stored one stays.
  const saved = ({ rule }: MutationParams<'ruleSave'>) => {
    const list = repo.list();
    const index = list.findIndex((r) => r.id === rule.id);
    if (index < 0) return null;
    const { endedAt } = list[index];
    const { endedAt: _drafted, ...edited } = rule;
    list[index] = {
      ...edited,
      enabled: list[index].enabled,
      ...(endedAt !== undefined ? { endedAt } : {}),
    };
    return list;
  };

  const deleted = (ids: string[]) => {
    const list = repo.list();
    // Built-ins can be turned off, never deleted.
    const gone = new Set(
      list.filter((r) => ids.includes(r.id) && !r.builtIn).map((r) => r.id),
    );
    return gone.size ? list.filter((r) => !gone.has(r.id)) : null;
  };

  const toggled = (ids: string[], enabled?: boolean) => {
    const list = repo.list();
    let changed = false;
    const next = list.map((rule) => {
      if (!ids.includes(rule.id)) return rule;
      const value = enabled ?? !rule.enabled;
      if (value === rule.enabled) return rule;
      changed = true;
      // Turned back on, an ended rule starts again.
      const { endedAt: _ended, ...rest } = rule;
      return { ...(value ? rest : rule), enabled: value };
    });
    return changed ? next : null;
  };

  const reordered = (ids: string[]) => {
    const list = repo.list();
    const byId = new Map(list.map((r) => [r.id, r]));
    const ordered = ids.map((id) => byId.get(id)).filter((r): r is Rule => !!r);
    // Anything the caller didn't mention keeps its place at the end.
    const rest = list.filter((r) => !ids.includes(r.id));
    const next = [...ordered, ...rest];
    return next.some((r, i) => r.id !== list[i]?.id) ? next : null;
  };

  const duplicated = (id: string, newId: string) => {
    const list = repo.list();
    const index = list.findIndex((r) => r.id === id);
    if (index < 0) return null;
    const { builtIn: _builtIn, ...rest } = list[index];
    const copy: Rule = { ...rest, id: newId, name: `${rest.name} (copy)` };
    list.splice(index + 1, 0, copy);
    return list;
  };

  const reset = (id: string) => {
    const list = repo.list();
    const index = list.findIndex((r) => r.id === id);
    const original = index >= 0 ? service.resetBuiltIn(list[index]) : null;
    if (!original) return null;
    list[index] = original;
    return list;
  };

  /** Statuses resolved against this site: id, else name, else unknown. */
  const resolve = (rule: Rule): Rule => {
    const known = deps.statuses
      .all()
      .flatMap((p) =>
        p.statuses.map((s) => ({ ...s, projectKey: p.projectKey })),
      );
    // Nothing fetched yet: keep the file's statuses as they are.
    if (known.length === 0) return rule;
    const unknown: string[] = [];
    const resolved = mapStatuses(rule, (status) => {
      const byId = status.id && known.find((k) => k.id === status.id);
      if (byId) return status;
      const byName = known.find(
        (k) => k.name.toLowerCase() === status.name.toLowerCase(),
      );
      // A name-only ref stays one: it means that name in every project.
      if (byName) return status.id ? { ...status, id: byName.id } : status;
      unknown.push(status.name);
      return null;
    });
    return unknown.length
      ? {
          ...resolved,
          enabled: false,
          problem: `Unknown status: ${[...new Set(unknown)].join(', ')}`,
        }
      : resolved;
  };

  const imported = ({
    rules: incoming,
    ids,
  }: MutationParams<'rulesImport'>) => {
    const chosen = incoming.filter((r) => !ids || ids.includes(r.id));
    if (chosen.length === 0) return null;
    const list = repo.list();
    for (const raw of chosen) {
      const rule = resolve(raw);
      const index = list.findIndex((r) => r.id === rule.id);
      if (index >= 0) list[index] = { ...rule, builtIn: list[index].builtIn };
      else list.push(rule);
    }
    return list;
  };

  const replacedStatus = ({
    from,
    to,
    except,
  }: MutationParams<'ruleReplaceStatus'>) => {
    let changed = false;
    const next = repo.list().map((rule) => {
      if (rule.id === except) return rule;
      const updated = mapStatuses(rule, (status) =>
        sameStatus(status, from) ? to : null,
      );
      if (JSON.stringify(updated) !== JSON.stringify(rule)) changed = true;
      return updated;
    });
    return changed ? next : null;
  };

  const run = (target: Rule[] | null) => {
    if (target) write(target);
  };

  return {
    ruleCreate: {
      run: (params) => {
        const target = created(params);
        if (!target) return;
        write(target);
        if (params.apply) service.resort();
      },
      undoable: (params) => {
        const step = plan(
          `Add “${params.rule.name}”`,
          `Added “${params.rule.name}”`,
          () => created(params),
        );
        return step && params.apply ? withResort(step) : step;
      },
    },
    ruleSave: {
      run: (params) => {
        const target = saved(params);
        if (!target) return;
        write(target);
        if (params.apply) service.resort();
      },
      undoable: (params) => {
        const step = plan(
          `Save “${params.rule.name}”`,
          `Saved “${params.rule.name}”`,
          () => saved(params),
          params.rule.id,
        );
        return step && params.apply ? withResort(step) : step;
      },
    },
    ruleDelete: {
      run: ({ ids }) => run(deleted(ids)),
      undoable: ({ ids }) =>
        plan(
          `Delete ${named(ids)}`,
          `Deleted ${named(ids)}`,
          () => deleted(ids),
          ids[0],
        ),
    },
    ruleToggle: {
      run: ({ ids, enabled }) => run(toggled(ids, enabled)),
      undoable: ({ ids, enabled }) =>
        plan(
          `Turn ${named(ids)} ${enabled === false ? 'off' : enabled ? 'on' : 'on / off'}`,
          `Turned ${named(ids)} ${enabled === false ? 'off' : enabled ? 'on' : 'on / off'}`,
          () => toggled(ids, enabled),
          ids[0],
        ),
    },
    ruleReorder: {
      run: ({ ids }) => run(reordered(ids)),
      undoable: ({ ids }) =>
        plan('Reorder rules', 'Reordered rules', () => reordered(ids)),
    },
    ruleDuplicate: {
      run: ({ id, newId }) => run(duplicated(id, newId)),
      undoable: ({ id, newId }) =>
        plan(
          `Duplicate ${named([id])}`,
          `Duplicated ${named([id])}`,
          () => duplicated(id, newId),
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
      run: (params) => run(imported(params)),
      undoable: (params) => {
        const count = params.ids?.length ?? params.rules.length;
        const what = `${count} ${count === 1 ? 'rule' : 'rules'}`;
        return plan(`Import ${what}`, `Imported ${what}`, () =>
          imported(params),
        );
      },
    },
    ruleReplaceStatus: {
      run: (params) => run(replacedStatus(params)),
      undoable: (params) =>
        plan(
          `Change ${params.from.name} to ${params.to.name}`,
          `Changed ${params.from.name} to ${params.to.name}`,
          () => replacedStatus(params),
        ),
    },
    rulesResort: {
      run: () => service.resort(),
      undoable: () => {
        // The changes as decided now, so a redo writes the same ones.
        const { changes } = service.resortPlan();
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
      },
    },
  };
}
