// The rules that ship with the app: only ones that name no statuses, so they
// are right on any Jira site. Team workflows are imported as JSON
// (docs/rules.md). Status changes, comments and linked moves count on issues
// you're assigned to or reported; mentions and assignments wherever you're
// involved, watched issues included.

import {
  DEFAULT_OPTIONS,
  ME,
  type ConditionRow,
  type Conditions,
  type Rule,
} from './model';

const notMe: ConditionRow = { field: 'changedBy', op: 'isNot', value: [ME] };
const NONE: Conditions = { match: 'all', conditions: [] };
/** On issues where I'm the assignee or reporter: not only watching. */
export const ASSIGNED_OR_REPORTED: Conditions = {
  match: 'all',
  conditions: [{ field: 'role', op: 'is', value: ['assignee', 'reporter'] }],
};

export const BUILT_IN_RULES: Rule[] = [
  {
    id: 'builtin-status',
    builtIn: 'status',
    name: 'Status changed by someone else',
    enabled: true,
    subject: 'issue',
    on: [{ type: 'change' }],
    event: {
      match: 'all',
      conditions: [{ field: 'change', op: 'is', value: ['status'] }, notMe],
    },
    if: ASSIGNED_OR_REPORTED,
    then: [{ do: 'needs_me', reason: 'Status changed' }],
    options: DEFAULT_OPTIONS,
  },
  {
    id: 'builtin-mention',
    builtIn: 'mention',
    name: 'Mentioned me',
    enabled: true,
    subject: 'issue',
    on: [{ type: 'change' }],
    event: {
      match: 'all',
      conditions: [{ field: 'change', op: 'is', value: ['mention'] }, notMe],
    },
    if: NONE,
    then: [{ do: 'needs_me', reason: 'Mentioned you' }],
    options: DEFAULT_OPTIONS,
  },
  {
    id: 'builtin-comment',
    builtIn: 'comment',
    name: 'Commented by someone else',
    enabled: true,
    subject: 'issue',
    on: [{ type: 'change' }],
    event: {
      match: 'all',
      conditions: [{ field: 'change', op: 'is', value: ['comment'] }, notMe],
    },
    if: ASSIGNED_OR_REPORTED,
    then: [{ do: 'needs_me', reason: 'New comment' }],
    options: DEFAULT_OPTIONS,
  },
  {
    id: 'builtin-assigned',
    builtIn: 'assigned',
    name: 'Assigned to me by someone else',
    enabled: true,
    subject: 'issue',
    on: [{ type: 'change' }],
    event: {
      match: 'all',
      conditions: [
        { field: 'change', op: 'is', value: ['assigned', 'created'] },
        notMe,
      ],
    },
    if: NONE,
    then: [{ do: 'needs_me', reason: 'Assigned to you' }],
    options: DEFAULT_OPTIONS,
  },
  {
    id: 'builtin-link',
    builtIn: 'link',
    name: 'Linked issue moved',
    enabled: true,
    subject: 'issue',
    on: [{ type: 'change' }],
    event: {
      match: 'all',
      conditions: [{ field: 'change', op: 'is', value: ['link'] }, notMe],
    },
    if: ASSIGNED_OR_REPORTED,
    then: [{ do: 'needs_me', reason: 'Linked issue moved' }],
    options: DEFAULT_OPTIONS,
  },
  {
    id: 'builtin-own-change',
    builtIn: 'ownChange',
    name: 'My own change clears the item',
    enabled: true,
    subject: 'issue',
    on: [{ type: 'change' }],
    // A move the user made on a linked issue is not acting on this one.
    event: {
      match: 'all',
      conditions: [
        { field: 'change', op: 'isNot', value: ['link'] },
        { field: 'changedBy', op: 'is', value: [ME] },
      ],
    },
    if: NONE,
    then: [{ do: 'clear' }],
    options: DEFAULT_OPTIONS,
  },
  {
    id: 'builtin-stale',
    builtIn: 'stale',
    name: 'In progress with no update for 3 days',
    enabled: true,
    subject: 'issue',
    on: [{ type: 'sync' }],
    event: NONE,
    if: {
      match: 'all',
      conditions: [
        { field: 'statusCategory', op: 'is', value: ['indeterminate'] },
        { field: 'assignee', op: 'is', value: [ME] },
        { field: 'noUpdateFor', op: 'moreThan', value: 72 },
      ],
    },
    then: [{ do: 'needs_me', reason: 'No update for 3 days' }],
    options: DEFAULT_OPTIONS,
  },
  {
    id: 'builtin-underlogged',
    builtIn: 'underLogged',
    name: 'Working day with under 6h logged',
    enabled: true,
    subject: 'day',
    on: [{ type: 'sync' }],
    event: NONE,
    if: {
      match: 'all',
      conditions: [
        { field: 'workingDay', op: 'is', value: true },
        { field: 'workingDaysAgo', op: 'lessThan', value: 6 },
        { field: 'loggedTime', op: 'lessThan', value: 6 },
      ],
    },
    then: [{ do: 'needs_me', reason: 'Under 6h logged' }],
    options: DEFAULT_OPTIONS,
  },
];

export const builtInRule = (builtIn: string) =>
  BUILT_IN_RULES.find((rule) => rule.builtIn === builtIn);
