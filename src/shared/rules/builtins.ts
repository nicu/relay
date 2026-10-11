// The rules that ship with the app: only ones that name no statuses, so they
// are right on any Jira site. They reproduce what Needs me showed before
// rules existed. Team workflows are imported as JSON (docs/rules.md).

import { DEFAULT_OPTIONS, ME, type ConditionRow, type Rule } from './model';

const notMe: ConditionRow = { field: 'changedBy', op: 'isNot', value: [ME] };

export const BUILT_IN_RULES: Rule[] = [
  {
    id: 'builtin-status',
    builtIn: 'status',
    name: 'Status changed by someone else',
    enabled: true,
    subject: 'issue',
    on: [{ type: 'change' }],
    if: {
      match: 'all',
      conditions: [{ field: 'change', op: 'is', value: ['status'] }, notMe],
    },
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
    if: {
      match: 'all',
      conditions: [{ field: 'change', op: 'is', value: ['mention'] }, notMe],
    },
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
    if: {
      match: 'all',
      conditions: [{ field: 'change', op: 'is', value: ['comment'] }, notMe],
    },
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
    if: {
      match: 'all',
      conditions: [
        { field: 'change', op: 'is', value: ['assigned', 'created'] },
        notMe,
      ],
    },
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
    if: {
      match: 'all',
      conditions: [{ field: 'change', op: 'is', value: ['link'] }, notMe],
    },
    then: [{ do: 'needs_me', reason: 'Linked issue moved' }],
    options: DEFAULT_OPTIONS,
  },
  {
    id: 'builtin-stale',
    builtIn: 'stale',
    name: 'In progress with no update for 3 days',
    enabled: true,
    subject: 'issue',
    on: [{ type: 'sync' }],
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
