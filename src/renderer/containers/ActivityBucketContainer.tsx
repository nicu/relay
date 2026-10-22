import type { Activity, ActivitySignal } from '../../shared/activity';
import { formatClock } from '../../shared/format';
import { isoDate } from '../../shared/calendar';
import { useActivityWeeks } from '../data/useActivity';
import { useActivityCursor } from '../hooks/useActivityCursor';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useNow } from '../hooks/useNow';
import {
  ActivityBucketPresenter,
  type ActivityBucketGroup,
} from '../presenters/ActivityBucketPresenter';
import {
  bucketSignals,
  bucketTitle,
  laneName,
  laneTone,
} from '../view/activityShape';

const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** Signals by issue, the busiest first; commits naming none last. */
function groupsOf(
  activity: Activity,
  signals: ActivitySignal[],
  time: (at: number) => string,
): ActivityBucketGroup[] {
  const byKey = new Map<string | null, ActivitySignal[]>();
  for (const signal of signals) {
    const key = signal.issueKey ?? null;
    byKey.set(key, [...(byKey.get(key) ?? []), signal]);
  }
  return [...byKey]
    .sort(
      ([a, x], [b, y]) =>
        Number(a === null) - Number(b === null) || y.length - x.length,
    )
    .map(([key, list]) => ({
      key,
      summary: key ? (activity.summaries[key] ?? '') : '',
      items: list.map((signal) => ({
        id: signal.id,
        time: time(signal.at),
        lane: laneName(activity, signal),
        tone: laneTone(activity, signal),
        label: signal.label,
      })),
    }));
}

/** The shown day's signals on the Activity page, or the picked half hour's. */
export function ActivityBucketContainer() {
  const [cursor] = useActivityCursor();
  const { weekStartsOn, timeFormat } = useCalendarPrefs();
  const today = isoDate(new Date(useNow()));
  const view = useActivityWeeks(cursor.day, today, weekStartsOn);
  const linkFor = useIssueLinks();
  const activity = view.data;
  if (!activity) return null;

  const bucket = cursor.picked ?? { lane: 'all', day: cursor.day, slot: null };
  const signals = bucketSignals(activity, bucket, view.window);
  const jira = signals.filter((s) => s.source === 'jira').length;
  const commits = signals.length - jira;
  return (
    <ActivityBucketPresenter
      heading={bucketTitle(bucket, view.window)}
      count={[
        plural(jira, 'Jira event', 'Jira events'),
        plural(commits, 'commit', 'commits'),
      ].join(' · ')}
      groups={groupsOf(activity, signals, (at) =>
        formatClock(new Date(at), timeFormat),
      )}
      linkFor={linkFor}
    />
  );
}
