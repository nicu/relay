// A condition row as the rule form draws it: its value, what its picker
// offers and what ticking a row gives, its warnings. The form wires the
// handlers; everything decided here is pure.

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
  renamedStatus,
  toggledKind,
  toggledStatus,
  toggledUser,
  toggledValue,
  usersInRules,
  withTypedUser,
  withTypedValue,
} from '../../shared/rules/edit';
import {
  staleStatuses,
  type SiteStatuses,
  type StatusChoice,
} from '../../shared/rules/statuses';
import { userName, valueText, workdayText } from '../../shared/rules/text';
import { keysIn } from '../../shared/keymap';
import type { Platform } from '../../shared/window-frame';
import { statusGroups } from './ruleStatuses';
import type { MouseEvent } from 'react';
import type { Face, StatusCategory } from '../../shared/data/models';
import { statusKind, type StatusKind } from '../../shared/workflow';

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
  /** A status's icon by its name, from the site's statuses. */
  statusOf?: (name: string) => StatusKind | undefined;
}

/** A picked value's mark before the words: a status's icon, a face. */
export type ConditionValueMark =
  | { kind: 'status'; status: StatusKind }
  | { kind: 'person'; name: string };

/** What a row's value shows before its words, as its picker's rows do. */
export function valueMarks(
  row: ConditionRow,
  statusOf: (name: string) => StatusKind | undefined = () => undefined,
): ConditionValueMark[] {
  if (!Array.isArray(row.value)) return [];
  const { kind } = FIELDS[row.field];
  if (kind === 'status')
    return (row.value as StatusRef[]).flatMap((ref) => {
      const status = statusOf(ref.name);
      return status ? [{ kind: 'status' as const, status }] : [];
    });
  if (kind === 'category')
    return (row.value as string[]).map((category) => ({
      kind: 'status' as const,
      status: statusKind({
        id: category,
        name: '',
        category: category as StatusCategory,
      }),
    }));
  if (kind === 'user')
    return (row.value as UserRef[]).map((user) => ({
      kind: 'person' as const,
      name: userName(user),
    }));
  return [];
}

/**
 * Testing instructions' value: no value of its own, but where it looks
 * (the field and its template, the same for every rule), set in its picker.
 */
export const TESTING_INSTRUCTIONS_VALUE = 'Field and template…';

/** A row's value: nothing, a number, a toggle, or a picker's button. */
export function conditionValueView(
  row: ConditionRow,
  context: ConditionValueContext,
): ConditionValueView {
  const { workdayHours, open, autoFocus, onOpen, onIssues, onValue } = context;
  if (row.field === 'testInstructions') {
    return { mode: 'picker', text: TESTING_INSTRUCTIONS_VALUE, open, onOpen };
  }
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
      return {
        mode: 'picker',
        text: valueText(row),
        open,
        onOpen,
        autoFocus,
        marks: valueMarks(row, context.statusOf),
      };
  }
}

/** The site's statuses a rule's saved ones are checked against. */
export interface StatusesKnown extends Pick<SiteStatuses, 'current' | 'names'> {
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
  return staleStatuses(refs, known, known.settled).map(({ ref, now }) =>
    now
      ? {
          text: `“${ref.name}” is now called “${now}”.`,
          actionLabel: 'Update',
          onAction: () => onValue(renamedStatus(refs, ref, now)),
        }
      : { text: `“${ref.name}” isn’t a status on this site.` },
  );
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
  choices: readonly StatusChoice[];
  loading: boolean;
  rules: readonly Rule[];
  platform: Platform;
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
    toggle: (key) => toggledStatus(choices, chosen, key),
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
          person: { name: userName(user) },
          checked: chosen.some((u) => u.id === user.id),
        })),
      },
    ],
    placeholder: 'Add an account ID…',
    // Blank text stays in the field.
    add: (typed) => ({
      clear: !!typed.trim(),
      value: withTypedUser(chosen, typed),
    }),
    toggle: (id) => toggledUser(chosen, known.get(id)!),
  };
}

function labelPicker(
  label: string,
  labels: Record<string, string>,
  chosen: string[],
  /** Each option's status icon (a status category's). */
  statusOf?: (id: string) => StatusKind,
): ConditionPickerView {
  return {
    label,
    groups: [
      {
        options: Object.entries(labels).map(([id, text]) => ({
          id,
          label: text,
          status: statusOf?.(id),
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
  platform: Platform,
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
    placeholder: keysIn('Type a value, then press {Enter}', platform),
    add: (typed) => ({ clear: true, value: withTypedValue(chosen, typed) }),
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
      return labelPicker(label, CATEGORY_LABELS, list as string[], (id) =>
        statusKind({ id, name: '', category: id as StatusCategory }),
      );
    default:
      return textPicker(row, label, list as string[], context.platform);
  }
}

export type ConditionValueView =
  | {
      mode: 'picker';
      text: string;
      onOpen: (e: MouseEvent<HTMLElement>) => void;
      open: boolean;
      /** Focused as its dialog opens: the value left to pick. */
      autoFocus?: boolean;
      /** Before its words: its statuses' icons, its people's faces. */
      marks?: ConditionValueMark[];
    }
  | {
      mode: 'number';
      text: string;
      suffix?: string;
      onChange: (text: string) => void;
    }
  | { mode: 'toggle'; text: string; onToggle: () => void }
  | { mode: 'none' };

export interface ConditionWarningView {
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}

export interface PickerOptionView {
  id: string;
  label: string;
  checked: boolean;
  meta?: string;
  /** People's options show their face. */
  person?: Face;
  /** Statuses' options show their icon. */
  status?: StatusKind;
}
export interface PickerGroupView {
  heading?: string;
  options: PickerOptionView[];
}
