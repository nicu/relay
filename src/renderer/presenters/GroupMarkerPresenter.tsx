import type { GroupMarker } from '../../shared/workflow';
import { Dot, ReleaseIcon, StatusIcon, Swatch } from '../primitives';

/** A group's leading mark: a status's icon, a dot, an epic swatch, or a release's role. */
export function GroupMarkerPresenter({ marker }: { marker: GroupMarker }) {
  if (marker.kind === 'swatch') return <Swatch tone={marker.tone} />;
  if (marker.kind === 'dot') return <Dot tone={marker.tone} />;
  if (marker.kind === 'status') return <StatusIcon kind={marker.status} />;
  return <ReleaseIcon place={marker} />;
}
