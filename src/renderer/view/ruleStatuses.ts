// The rule status picker's rows: every project's statuses, one per name,
// To do → In progress → Done (the rule editor's values, Move to, and the
// Test a change… dialog's Status from / to).

import type { IssueStatus, StatusCategory } from '../../shared/data/models';
import type { ProjectStatuses } from '../../shared/data/rules';
import type { StatusRef } from '../../shared/rules/model';
import type { PickerGroupView } from '../presenters/RuleValuePickerPresenter';

const CATEGORY_ORDER: StatusCategory[] = ['new', 'indeterminate', 'done'];

/** A status as the picker lists it: one per name, across projects. */
export interface StatusChoice {
  name: string;
  category: StatusCategory;
  /** Every status id with this name (several in team-managed projects). */
  ids: string[];
}

/** A picker row's id: the name, ignoring case. */
export const nameKey = (name: string) => name.toLowerCase();

/** Every project's statuses, one per name, To do → In progress → Done. */
export function statusChoices(projects: ProjectStatuses[]): StatusChoice[] {
  const byName = new Map<string, StatusChoice>();
  const add = (status: IssueStatus) => {
    const choice = byName.get(nameKey(status.name));
    if (!choice) {
      byName.set(nameKey(status.name), {
        name: status.name,
        category: status.category,
        ids: [status.id],
      });
    } else if (!choice.ids.includes(status.id)) {
      choice.ids.push(status.id);
    }
  };
  for (const project of projects) project.statuses.forEach(add);
  return [...byName.values()].sort(
    (a, b) =>
      CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category),
  );
}

/** A saved ref is this choice: by id (survives renames), else by name. */
export const isChoice = (ref: StatusRef, choice: StatusChoice) =>
  ref.id && choice.ids.includes(ref.id)
    ? true
    : nameKey(ref.name) === nameKey(choice.name);

/** One flat list, keyed by name; chosen statuses this site lacks go last. */
export function statusGroups(
  choices: StatusChoice[],
  chosen: StatusRef[],
): PickerGroupView[] {
  const missing = chosen.filter((s) => !choices.some((c) => isChoice(s, c)));
  return [
    {
      options: [
        ...choices.map((choice) => ({
          id: nameKey(choice.name),
          label: choice.name,
          checked: chosen.some((s) => isChoice(s, choice)),
        })),
        ...missing.map((s) => ({
          id: nameKey(s.name),
          label: s.name,
          checked: true,
        })),
      ],
    },
  ];
}

/** Whether a saved ref is the picker row `key`. */
export function isStatusKey(
  choices: StatusChoice[],
  ref: StatusRef,
  key: string,
) {
  const choice = choices.find((c) => nameKey(c.name) === key);
  return choice ? isChoice(ref, choice) : nameKey(ref.name) === key;
}

/** The ref a pick saves: the id when the name is one status, else the name. */
export function statusFromKey(
  choices: StatusChoice[],
  key: string,
): StatusRef | null {
  const choice = choices.find((c) => nameKey(c.name) === key);
  if (!choice) return null;
  return {
    id: choice.ids.length === 1 ? choice.ids[0] : '',
    name: choice.name,
  };
}
