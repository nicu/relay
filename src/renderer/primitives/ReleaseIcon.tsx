// A release's mark for its place in time, the same wherever it's drawn: a
// group's header on the Releases page, a row in the Release filter's menu.

import type { ReleasePlace, ReleaseRole } from '../../shared/release-lanes';
import { Dot } from './Dot';
import type { IconName } from './Icon';
import { ToneIcon, type IconTone } from './ToneIcon';

/** Shipped (past), current (now), next (to come). */
const RELEASE_MARK: Record<ReleaseRole, { name: IconName; tone: IconTone }> = {
  recent: { name: 'check', tone: 'ok' },
  current: { name: 'release', tone: 'info' },
  next: { name: 'calendar', tone: 'faint' },
};
const LATE_MARK = { name: 'warning', tone: 'bad' } as const;

/** Its icon in its tone; left behind by its line, a muted dot. */
export function ReleaseIcon({ place }: { place: ReleasePlace }) {
  const mark = place.late ? LATE_MARK : place.role && RELEASE_MARK[place.role];
  if (!mark) return <Dot tone="muted" />;
  return <ToneIcon name={mark.name} tone={mark.tone} size="sm" />;
}
