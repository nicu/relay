// The rule status picker's rows: the site's statuses (shared/rules/statuses),
// one per name, To do → In progress → Done (the rule editor's values and
// Move to).

import type { StatusRef } from '../../shared/rules/model';
import { statusKind } from '../../shared/workflow';
import {
  isChoice,
  nameKey,
  type StatusChoice,
} from '../../shared/rules/statuses';
import type { PickerGroupView } from './ruleCondition';

/** One flat list, keyed by name; chosen statuses this site lacks go last. */
export function statusGroups(
  choices: readonly StatusChoice[],
  chosen: readonly StatusRef[],
): PickerGroupView[] {
  const missing = chosen.filter((s) => !choices.some((c) => isChoice(s, c)));
  return [
    {
      options: [
        ...choices.map((choice) => ({
          id: nameKey(choice.name),
          label: choice.name,
          status: statusKind({ id: '', ...choice }),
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
