// The rules that ship with the app: only ones that name no statuses, so they
// are right on any Jira site. Team workflows are imported as JSON
// (docs/rules.md). Status changes, comments and blockers count on issues
// you're assigned to or reported; mentions, assignments and unassignments
// wherever you're involved, watched and mentioned issues included.

import {
  DEFAULT_OPTIONS,
  DEFAULT_SUMMARY,
  ME,
  WORKDAY,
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
    when: { kind: 'change' },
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
    if: ASSIGNED_OR_REPORTED,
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
    id: 'builtin-unassigned',
    builtIn: 'unassigned',
    name: 'Unassigned from me by someone else',
    enabled: true,
    when: { kind: 'change' },
    event: {
      match: 'all',
      conditions: [{ field: 'change', op: 'is', value: ['unassigned'] }, notMe],
    },
    if: NONE,
    then: [{ do: 'needs_me', reason: 'Unassigned from you' }],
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
    if: ASSIGNED_OR_REPORTED,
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
    id: 'builtin-quiet',
    builtIn: 'quiet',
    name: 'To do, no update for 60 working days',
    enabled: true,
    when: { kind: 'state' },
    event: NONE,
    if: {
      match: 'all',
      conditions: [
        { field: 'statusCategory', op: 'is', value: ['new'] },
        { field: 'assignee', op: 'is', value: [ME] },
        { field: 'noUpdateDays', op: 'moreThan', value: 60 },
      ],
    },
    then: [{ do: 'needs_me', reason: 'No update for 60 working days' }],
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
  {
    id: 'builtin-standup',
    builtIn: 'standup',
    name: 'Standup in Inbox',
    enabled: true,
    // Weekdays at 9: the action skips a day off (Settings › Region, the
    // calendar feed) and a day with nothing to report.
    when: DEFAULT_SUMMARY,
    event: NONE,
    // No If rows: a timer, its action at every slot.
    if: NONE,
    then: [{ do: 'standup' }],
    options: DEFAULT_OPTIONS,
  },
  // Evidence (rules/evidence.ts, board 4): each item reads what was found,
  // "Reopened 2× · QA ↔ In Progress 3×".
  {
    id: 'builtin-bounce-back',
    builtIn: 'bounceBack',
    name: 'Bounce-back',
    enabled: true,
    when: { kind: 'state' },
    event: NONE,
    // Yours and open, reopened or moved between two statuses 3+ times.
    if: {
      match: 'all',
      conditions: [
        ...ASSIGNED_OR_REPORTED.conditions,
        { field: 'statusCategory', op: 'isNot', value: ['done'] },
        { field: 'bounceBack', op: 'is', value: true },
      ],
    },
    then: [{ do: 'needs_me', reason: 'Bounce-back' }],
    options: DEFAULT_OPTIONS,
  },
  {
    id: 'builtin-blocker-done',
    builtIn: 'blockerDone',
    name: 'Blocker done',
    enabled: true,
    when: { kind: 'state' },
    event: NONE,
    // Yours or watched, open, and its last blocker moved to Done within 2
    // working days: nothing blocks it now. (Blocker moved says each move.)
    if: {
      match: 'all',
      conditions: [
        {
          field: 'role',
          op: 'is',
          value: ['assignee', 'reporter', 'watcher'],
        },
        { field: 'statusCategory', op: 'isNot', value: ['done'] },
        { field: 'blockerDone', op: 'lessThan', value: 2 },
      ],
    },
    then: [{ do: 'needs_me', reason: 'Blocker done' }],
    options: DEFAULT_OPTIONS,
  },
  {
    id: 'builtin-other-team',
    builtIn: 'otherTeam',
    name: 'Waiting on another team',
    enabled: true,
    when: { kind: 'state' },
    event: NONE,
    // Yours and open, blocked by another project's issue unchanged for
    // more than 5 working days.
    if: {
      match: 'all',
      conditions: [
        ...ASSIGNED_OR_REPORTED.conditions,
        { field: 'statusCategory', op: 'isNot', value: ['done'] },
        { field: 'waitingOnTeam', op: 'moreThan', value: 5 },
      ],
    },
    then: [{ do: 'needs_me', reason: 'Other team' }],
    options: DEFAULT_OPTIONS,
  },
  {
    // In review with someone, or blocked by their issue, and they've been
    // quiet in Jira and git (shared/waiting.ts): activity only.
    id: 'builtin-quiet-reviewer',
    builtIn: 'quietReviewer',
    name: 'Waiting on someone quiet',
    enabled: true,
    when: { kind: 'state' },
    event: NONE,
    if: {
      match: 'all',
      conditions: [
        { field: 'role', op: 'is', value: ['assignee', 'reporter'] },
        { field: 'waitingQuietDays', op: 'moreThan', value: 3 },
      ],
    },
    then: [
      {
        do: 'needs_me',
        reason: 'Waiting on {waitingOn}, quiet for {quietDays} working days',
      },
    ],
    options: DEFAULT_OPTIONS,
  },
  // Git and releases (shared/release-readiness.ts): off until turned on,
  // since they say nothing without linked repositories.
  {
    id: 'builtin-release-at-risk',
    builtIn: 'releaseAtRisk',
    name: 'Release at risk',
    enabled: false,
    when: { kind: 'state' },
    event: NONE,
    // Due within 5 working days, and flagged in it: still open, done but
    // not in its git tag, or in the tag but not in the release.
    if: {
      match: 'all',
      conditions: [
        { field: 'releaseAtRisk', op: 'lessThan', value: 5 },
        { field: 'role', op: 'is', value: ['assignee', 'reporter'] },
      ],
    },
    then: [{ do: 'needs_me', reason: 'Release at risk' }],
    options: DEFAULT_OPTIONS,
  },
  {
    id: 'builtin-merged-not-moved',
    builtIn: 'mergedNotMoved',
    name: 'Merged, not moved',
    enabled: false,
    when: { kind: 'state' },
    event: NONE,
    if: {
      match: 'all',
      conditions: [
        { field: 'mergedNotMoved', op: 'is', value: true },
        { field: 'assignee', op: 'is', value: [ME] },
      ],
    },
    then: [{ do: 'needs_me', reason: 'Merged, not moved' }],
    options: DEFAULT_OPTIONS,
  },
  {
    id: 'builtin-done-not-merged',
    builtIn: 'doneNotMerged',
    name: 'Done, not merged',
    enabled: false,
    when: { kind: 'state' },
    event: NONE,
    if: {
      match: 'all',
      conditions: [
        { field: 'doneNotMerged', op: 'is', value: true },
        { field: 'assignee', op: 'is', value: [ME] },
      ],
    },
    then: [{ do: 'needs_me', reason: 'Done, not merged' }],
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
