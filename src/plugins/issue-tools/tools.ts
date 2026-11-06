// Issue Tools' decisions, as pure functions of what it read (tested
// without the plugin host): how old an issue is, which are stale, the
// labels with the follow-up one, and issues as a Markdown list.

const DAY = 24 * 60 * 60 * 1000;

export interface IssueLike {
  key: string;
  summary: string;
  createdAt: number;
  updatedAt: number;
}

/** Whole days between two times, never below 0. */
export const daysBetween = (from: number, to: number) =>
  Math.max(0, Math.floor((to - from) / DAY));

/** `today`, `1 day`, `12 days`. */
export function daysText(days: number) {
  if (days === 0) return 'today';
  return `${days} day${days === 1 ? '' : 's'}`;
}

/** YYYY-MM-DD of a time, in UTC (the same on every machine). */
export const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

/** Not updated for `staleDays` days or more. */
export const isStale = (issue: IssueLike, now: number, staleDays: number) =>
  daysBetween(issue.updatedAt, now) >= staleDays;

/** The rail's fields: when it was made and last changed, and how long ago. */
export function ageFields(issue: IssueLike, now: number) {
  return [
    { label: 'Created', value: dayOf(issue.createdAt) },
    { label: 'Open for', value: daysText(daysBetween(issue.createdAt, now)) },
    {
      label: 'Last change',
      value:
        daysBetween(issue.updatedAt, now) === 0
          ? 'today'
          : `${daysText(daysBetween(issue.updatedAt, now))} ago`,
    },
  ];
}

/**
 * Each issue's badge, by key: `Follow up` when it has the follow-up label,
 * else `Stale` when it hasn't changed for `staleDays`; none otherwise.
 */
export function rowBadges(
  issues: readonly (IssueLike & { labels: readonly string[] })[],
  { label, now, staleDays }: { label: string; now: number; staleDays: number },
) {
  const badges: Record<string, { text: string; tone: 'info' | 'warn' }> = {};
  for (const issue of issues) {
    if (issue.labels.includes(label))
      badges[issue.key] = { text: 'Follow up', tone: 'info' };
    else if (isStale(issue, now, staleDays))
      badges[issue.key] = { text: 'Stale', tone: 'warn' };
  }
  return badges;
}

/** Its labels with `label` added, or null when it has it already. */
export function withLabel(labels: readonly string[], label: string) {
  return labels.includes(label) ? null : [...labels, label];
}

/** `- [ONE-12] Fix the login`, one line each, in the order given. */
export const markdownList = (issues: readonly IssueLike[]) =>
  issues.map((issue) => `- [${issue.key}] ${issue.summary}`).join('\n');

/** Its labels without `label`, or null when it hasn't it. */
export function withoutLabel(labels: readonly string[], label: string) {
  return labels.includes(label) ? labels.filter((l) => l !== label) : null;
}

// Follow up… (a form): what it asks, what's wrong with the answers, and the
// comment it writes.

const KINDS = [
  { value: 'question', label: 'Question' },
  { value: 'review', label: 'Review' },
  { value: 'reminder', label: 'Reminder' },
];

export interface FollowUpAnswers {
  kind?: unknown;
  note?: unknown;
  due?: unknown;
  related?: unknown;
  handTo?: unknown;
  label?: unknown;
}

/** The form for following up on `key`: the asks Relay draws, with `errors`. */
export function followUpAsks(
  key: string,
  label: string,
  errors: Record<string, string> = {},
) {
  return {
    asks: {
      title: `Follow up on ${key}`,
      submit: 'Follow up',
      fields: [
        {
          key: 'kind',
          label: 'Kind',
          type: 'choice',
          options: KINDS,
          default: 'question',
        },
        {
          key: 'note',
          label: 'What’s needed',
          type: 'multiline',
          required: true,
          placeholder: 'Ask, or say what to check',
        },
        {
          key: 'due',
          label: 'Due',
          type: 'date',
          hint: 'Sets the issue’s due date: today or later.',
        },
        { key: 'related', label: 'Related issue', type: 'issue' },
        { key: 'handTo', label: 'Hand to', type: 'person' },
        {
          key: 'label',
          label: `Add the ${label} label`,
          type: 'toggle',
          default: true,
        },
      ],
      errors,
    },
  };
}

/** What's wrong with the answers, by field: `due` before `today` (YYYY-MM-DD). */
export function followUpErrors(answers: FollowUpAnswers, today: string) {
  const errors: Record<string, string> = {};
  if (typeof answers.note !== 'string' || !answers.note.trim())
    errors.note = 'Say what’s needed.';
  if (typeof answers.due === 'string' && answers.due && answers.due < today)
    errors.due = 'Pick today or a later day.';
  return errors;
}

/** The comment it writes: `**Question:** note`, then the due day and related issue. */
export function followUpComment(answers: FollowUpAnswers) {
  const kind =
    KINDS.find((k) => k.value === answers.kind)?.label ?? KINDS[0].label;
  const lines = [`**${kind}:** ${String(answers.note ?? '').trim()}`];
  const more = [
    typeof answers.due === 'string' && answers.due ? `Due ${answers.due}` : '',
    typeof answers.related === 'string' && answers.related
      ? `Related: ${answers.related}`
      : '',
  ].filter(Boolean);
  if (more.length) lines.push('', more.join(' · '));
  return lines.join('\n');
}

// The Follow-ups view: your issues in sections (to follow up, stale, the
// rest), and one plain row per project with how many are stale.

export interface BoardIssue extends IssueLike {
  projectKey: string;
  labels: readonly string[];
  status: string;
}

const issueRow = (
  issue: BoardIssue,
  now: number,
  badge?: { text: string; tone: string },
) => ({
  id: issue.key,
  title: issue.summary,
  issueKey: issue.key,
  ...(badge ? { badge } : {}),
  actions: [
    { title: 'Follow up…', command: 'followUpWith', key: 'f' },
    { title: 'Add follow-up label', command: 'followUp', key: 't' },
  ],
  detail: {
    markdown: `**${issue.key}** ${issue.summary}\n\nUnchanged for ${daysText(daysBetween(issue.updatedAt, now))}.`,
    fields: [
      { label: 'Status', value: issue.status },
      ...ageFields(issue, now),
      { label: 'Labels', value: issue.labels.join(', ') || 'None' },
    ],
  },
});

/** The view Relay draws: sections of rows, with a filter of which issues. */
export function boardView(
  issues: readonly BoardIssue[],
  {
    label,
    now,
    staleDays,
    filter,
  }: { label: string; now: number; staleDays: number; filter: string },
) {
  const followUps = issues.filter((issue) => issue.labels.includes(label));
  const stale = issues.filter(
    (issue) => !issue.labels.includes(label) && isStale(issue, now, staleDays),
  );
  const rest = issues.filter(
    (issue) => !followUps.includes(issue) && !stale.includes(issue),
  );
  const projects = [...new Set(issues.map((issue) => issue.projectKey))].sort();
  return {
    search: 'Search follow-ups',
    empty: 'Nothing to follow up.',
    filter: {
      label: 'Issues',
      value: filter,
      options: [
        { value: 'assigned', label: 'Assigned to me' },
        { value: 'involved', label: 'I’m involved in' },
      ],
    },
    sections: [
      {
        id: 'follow-up',
        title: 'Follow up',
        rows: followUps.map((issue) =>
          issueRow(issue, now, { text: 'Follow up', tone: 'info' }),
        ),
      },
      {
        id: 'stale',
        title: 'Stale',
        rows: stale.map((issue) =>
          issueRow(issue, now, { text: 'Stale', tone: 'warn' }),
        ),
      },
      { id: 'fresh', title: 'Fresh', rows: rest.map((i) => issueRow(i, now)) },
      {
        id: 'projects',
        title: 'Projects',
        rows: projects.map((project) => {
          const mine = issues.filter((issue) => issue.projectKey === project);
          const old = mine.filter((issue) => stale.includes(issue));
          return {
            id: `project-${project}`,
            title: project,
            subtitle: `${mine.length} open · ${old.length} stale`,
            keywords: ['project'],
            ...(old.length ? { badge: { text: 'Stale', tone: 'warn' } } : {}),
            actions: [
              {
                title: 'Count open issues',
                command: 'openCount',
                params: { project },
                key: 'c',
              },
              ...(old.length
                ? [
                    {
                      title: `Follow up ${old.length} stale`,
                      command: 'followUp',
                      params: { keys: old.map((issue) => issue.key) },
                      key: 't',
                    },
                  ]
                : []),
            ],
            detail: {
              markdown: `**${project}**: ${mine.length} of your issues, ${old.length} unchanged for ${daysText(staleDays)} or more.`,
              fields: old.map((issue) => ({
                label: issue.key,
                value: issue.summary,
              })),
            },
          };
        }),
      },
    ],
  };
}
