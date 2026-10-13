import type { GroupMarker } from '../../shared/workflow';
import { Dot, StatusIcon, Swatch } from '../primitives';

/** A group's leading mark: status dot or icon, or epic swatch. */
export function GroupMarkerPresenter({ marker }: { marker: GroupMarker }) {
  if (marker.kind === 'status') return <StatusIcon kind={marker.status} />;
  return marker.kind === 'swatch' ? (
    <Swatch tone={marker.tone} />
  ) : (
    <Dot tone={marker.tone} />
  );
}
