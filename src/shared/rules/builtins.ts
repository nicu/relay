// The rules that ship with the app: only ones that name no statuses, so they
// are right on any Jira site. Team workflows are imported as JSON
// (docs/rules.md). Comments, blockers and being put on a release count on issues you're assigned to, reported or worked on (a
// contributor: assigned before, or changed or logged time on it); mentions
// and assignments wherever you're involved, watched and mentioned issues
// included.

import {
  DEFAULT_OPTIONS,
  ME,
  WORKDAY,
  type ConditionRow,
  type Conditions,
  type Rule,
} from './model';

const notMe: ConditionRow = { field: 'changedBy', op: 'isNot', value: [ME] };
const NONE: Conditions = { match: 'all', conditions: [] };
/** On issues where I'm the assignee or reporter, as first shipped. */
export const ASSIGNED_OR_REPORTED: Conditions = {
  match: 'all',
  conditions: [{ field: 'role', op: 'is', value: ['assignee', 'reporter'] }],
};
/**
 * On issues where I'm the assignee, reporter or a contributor (passed on to
 * test, still mine to follow): not only watching.
 */
export const MY_ISSUES: Conditions = {
  match: 'all',
  conditions: [
    {
      field: 'role',
      op: 'is',
      value: ['assignee', 'reporter', 'contributor'],
    },
  ],
};

export const BUILT_IN_RULES: Rule[] = [
  {
    id: 'builtin-mention',
    builtIn: 'mention',
    name: 'Mentioned me',
    enabled: true,
    when: { kind: 'change' },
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
    when: { kind: 'change' },
    event: {
      match: 'all',
      conditions: [{ field: 'change', op: 'is', value: ['comment'] }, notMe],
    },
    if: MY_ISSUES,
    then: [{ do: 'needs_me', reason: 'New comment' }],
    options: DEFAULT_OPTIONS,
  },
  {
    id: 'builtin-assigned',
    builtIn: 'assigned',
    name: 'Assigned to me by someone else',
    enabled: true,
    when: { kind: 'change' },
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
    id: 'builtin-release',
    builtIn: 'release',
    name: 'Added to a release by someone else',
    enabled: true,
    when: { kind: 'change' },
    event: {
      match: 'all',
      conditions: [{ field: 'change', op: 'is', value: ['release'] }, notMe],
    },
    if: MY_ISSUES,
    then: [{ do: 'needs_me', reason: 'Added to {release} · {release.when}' }],
    options: DEFAULT_OPTIONS,
  },
  {
    id: 'builtin-link',
    builtIn: 'link',
    name: 'Blocker moved',
    enabled: true,
    when: { kind: 'change' },
    // A linked issue that blocks mine moved: "my issue is blocked by it".
    event: {
      match: 'all',
      conditions: [
        { field: 'change', op: 'is', value: ['link'] },
        { field: 'linkRelation', op: 'is', value: ['is blocked by'] },
        notMe,
      ],
    },
    if: MY_ISSUES,
    then: [{ do: 'needs_me', reason: 'Blocker moved' }],
    options: DEFAULT_OPTIONS,
  },
  {
    id: 'builtin-own-change',
    builtIn: 'ownChange',
    name: 'My own change clears the item',
    enabled: true,
    when: { kind: 'change' },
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
    name: 'In progress, no update for 3 working days',
    enabled: true,
    when: { kind: 'state' },
    event: NONE,
    if: {
      match: 'all',
      conditions: [
        { field: 'statusCategory', op: 'is', value: ['indeterminate'] },
        { field: 'assignee', op: 'is', value: [ME] },
        { field: 'noUpdateDays', op: 'moreThan', value: 3 },
      ],
    },
    then: [{ do: 'needs_me', reason: 'No update for 3 working days' }],
    options: DEFAULT_OPTIONS,
  },
  {
    // A suggestion: shipped off, since what a release date means varies by
    // team. Below 3 includes a late Current (Release in counts down past 0),
    // never a version left behind (it counts nothing).
    id: 'builtin-release-soon',
    builtIn: 'releaseSoon',
    name: 'Release in under 3 working days, not done',
    enabled: false,
    when: { kind: 'state' },
    event: NONE,
    if: {
      match: 'all',
      conditions: [
        { field: 'statusCategory', op: 'isNot', value: ['done'] },
        { field: 'assignee', op: 'is', value: [ME] },
        { field: 'releaseDays', op: 'lessThan', value: 3 },
      ],
    },
    then: [{ do: 'needs_me', reason: '{release} · {release.when}' }],
    options: DEFAULT_OPTIONS,
  },
  {
    id: 'builtin-underlogged',
    builtIn: 'underLogged',
    name: 'Workday under its hours',
    enabled: true,
    when: { kind: 'day' },
    event: NONE,
    // The last 5 working days, each logged under a working day's length.
    if: {
      match: 'all',
      conditions: [
        { field: 'workingDay', op: 'is', value: true },
        { field: 'workingDaysAgo', op: 'lessThan', value: 6 },
        { field: 'loggedTime', op: 'lessThan', value: WORKDAY },
      ],
    },
    then: [{ do: 'needs_me', reason: 'Under {hours} logged' }],
    options: DEFAULT_OPTIONS,
  },
];

/**
 * Built-ins as an earlier version shipped them (as read today: "No update
 * for" in working days), for `upgradeBuiltIns`: one still like this is
 * brought to the current default, once (docs/rules.md › Built-in rules).
 */
export const SHIPPED_BEFORE: Pick<
  Rule,
  'builtIn' | 'name' | 'event' | 'if' | 'then'
>[] = [
  {
    builtIn: 'link',
    name: 'Linked issue moved',
    event: {
      match: 'all',
      conditions: [{ field: 'change', op: 'is', value: ['link'] }, notMe],
    },
    if: ASSIGNED_OR_REPORTED,
    then: [{ do: 'needs_me', reason: 'Linked issue moved' }],
  },
  {
    builtIn: 'stale',
    name: 'In progress with no update for 3 days',
    event: NONE,
    if: {
      match: 'all',
      conditions: [
        { field: 'statusCategory', op: 'is', value: ['indeterminate'] },
        { field: 'assignee', op: 'is', value: [ME] },
        { field: 'noUpdateDays', op: 'moreThan', value: 3 },
      ],
    },
    then: [{ do: 'needs_me', reason: 'No update for 3 days' }],
  },
  {
    builtIn: 'underLogged',
    name: 'Working day with under 6h logged',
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
  },
];

export const builtInRule = (builtIn: string) =>
  BUILT_IN_RULES.find((rule) => rule.builtIn === builtIn);
