import type { GroupMarker } from '../../shared/workflow';
import {
  Avatar,
  Dot,
  PropDotMark,
  ReleaseIcon,
  StatusIcon,
  Swatch,
} from '../primitives';

/**
 * A group's leading mark: a status's icon, a dot, an epic swatch, a
 * priority's dot, a person's avatar, or a release's role.
 */
export function GroupMarkerPresenter({ marker }: { marker: GroupMarker }) {
  if (marker.kind === 'swatch') return <Swatch tone={marker.tone} />;
  if (marker.kind === 'dot') return <Dot tone={marker.tone} />;
  if (marker.kind === 'status') return <StatusIcon kind={marker.status} />;
  if (marker.kind === 'priority')
    return (
      <PropDotMark
        dot={marker.level ? { priority: marker.level } : { plain: true }}
      />
    );
  if (marker.kind === 'person')
    return (
      <Avatar
        name={marker.name}
        src={marker.avatarUrl}
        size="xs"
        empty={marker.empty}
      />
    );
  return <ReleaseIcon place={marker} />;
}
