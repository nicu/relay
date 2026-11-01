// A condition row as the rule form draws it: its value, what its picker
// offers and what ticking a row gives, its warnings. The form wires the
// handlers; everything decided here is pure.

import type { MouseEvent } from 'react';
import type { ProjectStatuses } from '../../shared/data/rules';
import {
  CATEGORY_LABELS,
  CHANGE_LABELS,
  FIELDS,
  LINK_RELATIONS,
  ROLE_LABELS,
  WORKDAY,
  needsValue,
  type ConditionRow,
  type ConditionValue,
  type Rule,
  type StatusRef,
  type UserRef,
} from '../../shared/rules/model';
import {
  toggledKind,
  toggledValue,
  usersInRules,
} from '../../shared/rules/edit';
import { userName, valueText, workdayText } from '../../shared/rules/text';
import type {
  ConditionValueView,
  ConditionWarningView,
} from '../presenters/RuleConditionRowPresenter';
import type { PickerGroupView } from '../presenters/RuleValuePickerPresenter';
import {
  isStatusKey,
  nameKey,
  statusFromKey,
  statusGroups,
  type StatusChoice,
} from './ruleStatuses';

/** What the row's handlers do; the value is decided here. */
export interface ConditionValueContext {
  workdayHours: number;
  /** Its picker is showing. */
  open: boolean;
  /** The value a dialog focuses as it opens. */
  autoFocus: boolean;
  onOpen: (event: MouseEvent<HTMLElement>) => void;
  /** Issue is: the `#` menu instead of a popover. */
  onIssues: (event: MouseEvent<HTMLElement>) => void;
  /** `typing`: from a text field. */
  onValue: (value: ConditionValue, typing?: boolean) => void;
}

/** A row's value: nothing, a number, a toggle, or a picker's button. */
export function conditionValueView(
  row: ConditionRow,
  context: ConditionValueContext,
): ConditionValueView {
  const { workdayHours, open, autoFocus, onOpen, onIssues, onValue } = context;
  if (!needsValue(row.op)) return { mode: 'none' };
  if (row.field === 'issue') {
    return {
      mode: 'picker',
      text: valueText(row),
      open: false,
      onOpen: onIssues,
    };
  }
  const { kind } = FIELDS[row.field];
  switch (kind) {
    case 'duration':
    case 'days':
    case 'number':
      // A working day's length: clicking it turns it into those hours.
      if (row.value === WORKDAY) {
        return {
          mode: 'toggle',
          text: workdayText(workdayHours),
          onToggle: () => onValue(workdayHours),
        };
      }
      return {
        mode: 'number',
        text: typeof row.value === 'number' ? String(row.value) : '',
        suffix:
          kind === 'duration'
            ? 'h'
            : kind === 'days'
              ? 'working days'
              : undefined,
        onChange: (text) => {
          const value = Number(text);
          onValue(text.trim() && Number.isFinite(value) ? value : null, true);
        },
      };
    case 'boolean':
      return {
        mode: 'toggle',
        text: row.value ? 'yes' : 'no',
        onToggle: () => onValue(!row.value),
      };
    case 'filled':
      return { mode: 'none' };
    default:
      return { mode: 'picker', text: valueText(row), open, onOpen, autoFocus };
  }
}

/** Every status id's current name. */
export function statusNames(projects: readonly ProjectStatuses[]) {
  const names = new Map<string, string>();
  for (const project of projects) {
    for (const status of project.statuses) names.set(status.id, status.name);
  }
  return names;
}

/** The site's statuses as a rule's saved ones are checked against. */
export interface StatusesKnown {
  /** Status id → its name now (`statusNames`). */
  current: ReadonlyMap<string, string>;
  /** The names picked from, by `nameKey`. */
  names: ReadonlySet<string>;
  /** Read, so a status missing from them really is missing. */
  settled: boolean;
}

/** A renamed status can be updated; one the site lacks is only said. */
export function conditionWarnings(
  row: ConditionRow,
  known: StatusesKnown,
  onValue: (value: ConditionValue) => void,
): ConditionWarningView[] {
  if (FIELDS[row.field].kind !== 'status' || !Array.isArray(row.value)) {
    return [];
  }
  const refs = row.value as StatusRef[];
  const warnings: ConditionWarningView[] = [];
  for (const ref of refs) {
    const current = ref.id
      ? known.current.get(ref.id)
      : known.names.has(nameKey(ref.name))
        ? ref.name
        : undefined;
    if (current && current !== ref.name) {
      warnings.push({
        text: `“${ref.name}” is now called “${current}”.`,
        actionLabel: 'Update',
        onAction: () =>
          onValue(refs.map((s) => (s === ref ? { ...s, name: current } : s))),
      });
    } else if (!current && known.settled) {
      warnings.push({ text: `“${ref.name}” isn’t a status on this site.` });
    }
  }
  return warnings;
}

/** What a value picker shows, and what each thing done in it gives. */
export interface ConditionPickerView {
  label: string;
  groups: PickerGroupView[];
  empty?: string;
  /** A text field to add a value, with `add`. */
  placeholder?: string;
  chips?: { id: string; label: string }[];
  /** The value once this option is ticked or unticked. */
  toggle: (id: string) => ConditionValue;
  removeChip?: (id: string) => ConditionValue;
  /** ↵ in the field: whether it empties, and the value, if that changes. */
  add?: (text: string) => { clear: boolean; value?: ConditionValue };
  /** Statuses: a pick may offer "Also change it in N other rules". */
  statuses?: boolean;
}

export interface ConditionPickerContext {
  choices: StatusChoice[];
  loading: boolean;
  rules: readonly Rule[];
}

function statusPicker(
  label: string,
  chosen: StatusRef[],
  { choices, loading }: ConditionPickerContext,
): ConditionPickerView {
  return {
    label,
    statuses: true,
    groups: statusGroups(choices, chosen),
    empty: loading
      ? 'Loading statuses…'
      : 'No statuses yet; they’re loading from Jira.',
    toggle: (key) => {
      const existing = chosen.find((s) => isStatusKey(choices, s, key));
      if (existing) return chosen.filter((s) => s !== existing);
      const ref = statusFromKey(choices, key);
      return [...chosen, ...(ref ? [ref] : [])];
    },
  };
}

function userPicker(
  label: string,
  chosen: UserRef[],
  rules: readonly Rule[],
): ConditionPickerView {
  const known = usersInRules(rules, chosen);
  return {
    label,
    groups: [
      {
        options: [...known.values()].map((user) => ({
          id: user.id,
          label: userName(user),
          checked: chosen.some((u) => u.id === user.id),
        })),
      },
    ],
    placeholder: 'Add an account ID…',
    add: (typed) => {
      const text = typed.trim();
      if (!text) return { clear: false };
      if (chosen.some((u) => u.id === text)) return { clear: true };
      return { clear: true, value: [...chosen, { id: text, name: text }] };
    },
    toggle: (id) =>
      chosen.some((u) => u.id === id)
        ? chosen.filter((u) => u.id !== id)
        : [...chosen, known.get(id)!],
  };
}

function labelPicker(
  label: string,
  labels: Record<string, string>,
  chosen: string[],
): ConditionPickerView {
  return {
    label,
    groups: [
      {
        options: Object.entries(labels).map(([id, text]) => ({
          id,
          label: text,
          checked: chosen.includes(id),
        })),
      },
    ],
    toggle: (id) => toggledKind(chosen, id),
  };
}

/** Free text: chips; a link also offers Jira's default link types. */
function textPicker(
  row: ConditionRow,
  label: string,
  chosen: string[],
): ConditionPickerView {
  const suggested = row.field === 'linkRelation' ? LINK_RELATIONS : [];
  return {
    label,
    groups:
      suggested.length > 0
        ? [
            {
              options: suggested.map((value) => ({
                id: value,
                label: value,
                checked: chosen.includes(value),
              })),
            },
          ]
        : [],
    placeholder: 'Type a value, then ↵',
    add: (typed) => {
      const text = typed.trim();
      return text && !chosen.includes(text)
        ? { clear: true, value: [...chosen, text] }
        : { clear: true };
    },
    chips: chosen
      .filter((value) => !suggested.includes(value))
      .map((value) => ({ id: value, label: value })),
    removeChip: (id) => chosen.filter((v) => v !== id),
    toggle: (id) => toggledValue(chosen, id),
  };
}

/** The picker for a row's value, by its field's kind. */
export function conditionPicker(
  row: ConditionRow,
  context: ConditionPickerContext,
): ConditionPickerView {
  const { kind, label } = FIELDS[row.field];
  const list = (row.value as unknown[] | null) ?? [];
  switch (kind) {
    case 'status':
      return statusPicker(label, list as StatusRef[], context);
    case 'user':
      return userPicker(label, list as UserRef[], context.rules);
    case 'change':
      return labelPicker(label, CHANGE_LABELS, list as string[]);
    case 'role':
      return labelPicker(label, ROLE_LABELS, list as string[]);
    case 'category':
      return labelPicker(label, CATEGORY_LABELS, list as string[]);
    default:
      return textPicker(row, label, list as string[]);
  }
}
