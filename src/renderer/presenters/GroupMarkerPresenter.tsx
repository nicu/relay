import type { ReleaseRole } from '../../shared/release-lanes';
import type { GroupMarker } from '../../shared/workflow';
import {
  Dot,
  StatusIcon,
  Swatch,
  ToneIcon,
  type IconName,
  type IconTone,
} from '../primitives';

/** A release's place in time: shipped (past), current (now), next (to come). */
const RELEASE_MARK: Record<ReleaseRole, { name: IconName; tone: IconTone }> = {
  recent: { name: 'check', tone: 'ok' },
  current: { name: 'release', tone: 'info' },
  next: { name: 'calendar', tone: 'faint' },
};
const LATE_MARK = { name: 'warning', tone: 'bad' } as const;

/** A group's leading mark: a status's icon, a dot, an epic swatch, or a release's role. */
export function GroupMarkerPresenter({ marker }: { marker: GroupMarker }) {
  if (marker.kind === 'swatch') return <Swatch tone={marker.tone} />;
  if (marker.kind === 'dot') return <Dot tone={marker.tone} />;
  if (marker.kind === 'status') return <StatusIcon kind={marker.status} />;
  const mark = marker.late
    ? LATE_MARK
    : marker.role && RELEASE_MARK[marker.role];
  if (!mark) return <Dot tone="muted" />;
  return <ToneIcon name={mark.name} tone={mark.tone} size="sm" />;
}
