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
