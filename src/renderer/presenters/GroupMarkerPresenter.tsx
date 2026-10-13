import type { GroupMarker } from '../../shared/workflow';
import { Dot, Swatch } from '../primitives';

/** A group's leading mark: status dot or epic swatch. */
export function GroupMarkerPresenter({ marker }: { marker: GroupMarker }) {
  return marker.kind === 'swatch' ? (
    <Swatch tone={marker.tone} />
  ) : (
    <Dot tone={marker.tone} />
  );
}
