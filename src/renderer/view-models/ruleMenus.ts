// The rule form's menus as entries: what each offers and which is checked.
// The handlers say what a pick does.

import {
  allowsAction,
  FIELDS,
  OP_LABELS,
  WHEN_KINDS,
  WORKDAY,
  type ActionKind,
  type ConditionRow,
  type FieldKey,
  type Match,
  type Op,
  type WhenKind,
} from '../../shared/rules/model';
import {
  ACTION_LABELS,
  WHEN_CHOICES,
  workdayText,
} from '../../shared/rules/text';
import type { MenuEntry } from '../hooks/useContextMenu';
import { ACTION_GROUPS } from './ruleActionKinds';

/**
 * A row's field menu: the block's own fields (docs/rules.md › Fields), then
 * for a top-level row Any of… and All of…, which group it.
 */
export function fieldEntries(
  fields: readonly FieldKey[],
  row: ConditionRow,
  onField: (field: FieldKey) => void,
  onGroup?: (match: Match) => void,
): MenuEntry[] {
  const entries: MenuEntry[] = fields.map((field) => ({
    label: FIELDS[field].label,
    run: () => field !== row.field && onField(field),
  }));
  if (onGroup) {
    entries.push(
      { separator: true },
      { label: 'Any of…', run: () => onGroup('any') },
      { label: 'All of…', run: () => onGroup('all') },
    );
  }
  return entries;
}

/**
 * A row's operators; logged time also goes against the working day's
 * length, whatever it is set to.
 */
export function opEntries(
  row: ConditionRow,
  workdayHours: number,
  onOp: (op: Op) => void,
  onWorkday: (op: Op) => void,
): MenuEntry[] {
  const { ops } = FIELDS[row.field];
  const entries: MenuEntry[] = ops.map((op) => ({
    label: OP_LABELS[op],
    run: () => onOp(op),
  }));
  if (row.field === 'loggedTime') {
    entries.push(
      { separator: true },
      ...ops.map((op): MenuEntry => ({
        label: `${OP_LABELS[op]} ${workdayText(workdayHours)}`,
        checked: row.op === op && row.value === WORKDAY,
        run: () => onWorkday(op),
      })),
    );
  }
  return entries;
}

/** A group's All / Any menu, and Ungroup. */
export const groupEntries = (
  onMatch: (match: Match) => void,
  onUngroup: () => void,
): MenuEntry[] => [
  { label: 'Any of…', run: () => onMatch('any') },
  { label: 'All of…', run: () => onMatch('all') },
  { separator: true },
  { label: 'Ungroup', run: onUngroup },
];

/** The menu of the four When kinds, the rule's checked. */
export const whenEntries = (
  current: WhenKind,
  onPick: (kind: WhenKind) => void,
): MenuEntry[] =>
  WHEN_KINDS.map((kind) => ({
    label: WHEN_CHOICES[kind].label,
    checked: current === kind,
    run: () => onPick(kind),
  }));

/**
 * `+ Add action`, by group: what the rule's When allows, and Ask the
 * Assistant only once a model is set up.
 */
export function actionEntries(
  when: WhenKind,
  assistantSetUp: boolean,
  onPick: (kind: ActionKind) => void,
): MenuEntry[] {
  const entries: MenuEntry[] = [];
  for (const group of ACTION_GROUPS) {
    const kinds = group.kinds.filter(
      (kind) =>
        allowsAction(when, kind) && (kind !== 'assistant' || assistantSetUp),
    );
    if (kinds.length === 0) continue;
    if (entries.length > 0) entries.push({ separator: true });
    entries.push({ header: group.title });
    for (const kind of kinds) {
      entries.push({
        label:
          group.title === 'Jira'
            ? `${ACTION_LABELS[kind]} · asks first`
            : ACTION_LABELS[kind],
        run: () => onPick(kind),
      });
    }
  }
  return entries;
}
