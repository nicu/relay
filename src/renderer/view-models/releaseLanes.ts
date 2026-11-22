// The Releases page's right panel: its releases by role (Shipped, Current,
// Next), each a rail row with its day and how far along it is.

import type { WorkCalendar } from '../../shared/calendar';
import { dayStart } from '../../shared/calendar';
import type { Issue } from '../../shared/data/models';
import { formatShortDay } from '../../shared/format';
import {
  laneDetail,
  laneOf,
  RELEASE_ROLE_LABEL,
  type ReleaseLane,
  type ReleaseRole,
} from '../../shared/release-lanes';
import { isLate } from '../../shared/release-schedule';

export interface ReleaseLaneView {
  key: string;
  name: string;
  role: ReleaseRole;
  late: boolean;
  /** `Fri 20 Nov · 3/8`. */
  meta: string;
  /** What hovering says: `Current · Fri 20 Nov · 2 working days left`. */
  title: string;
}

export const RELEASE_ROLES: readonly ReleaseRole[] = [
  'recent',
  'current',
  'next',
];

/** The page's releases by role, in its order, each with its issues done. */
export function releaseLaneViews(
  lanes: readonly ReleaseLane[],
  issues: readonly Pick<Issue, 'fixVersions' | 'status'>[],
  now: number,
  calendar: WorkCalendar,
): { role: ReleaseRole; title: string; lanes: ReleaseLaneView[] }[] {
  const counts = new Map<string, { done: number; total: number }>();
  for (const issue of issues) {
    const lane = laneOf(issue.fixVersions, lanes);
    if (!lane) continue;
    const count = counts.get(lane.key) ?? { done: 0, total: 0 };
    count.total += 1;
    if (issue.status.category === 'done') count.done += 1;
    counts.set(lane.key, count);
  }
  const view = (lane: ReleaseLane): ReleaseLaneView => {
    const count = counts.get(lane.key);
    const day = lane.date
      ? formatShortDay(dayStart(lane.date), { near: now })
      : 'no date';
    return {
      key: lane.key,
      name: lane.name,
      role: lane.role,
      late: !lane.released && isLate(lane, now),
      meta: count ? `${day} · ${count.done}/${count.total}` : day,
      title: laneDetail(lane, now, calendar),
    };
  };
  return RELEASE_ROLES.map((role) => ({
    role,
    title: RELEASE_ROLE_LABEL[role],
    lanes: lanes.filter((lane) => lane.role === role).map(view),
  })).filter((group) => group.lanes.length > 0);
}
