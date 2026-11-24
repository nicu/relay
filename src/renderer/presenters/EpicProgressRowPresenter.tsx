import type { EpicTone } from '../../shared/workflow';
import { RailItem, Swatch } from '../primitives';

/** An epic and how far along it is ("11%", "—" while unknown). */
export function EpicProgressRowPresenter({
  name,
  tone,
  progress,
  focused,
}: {
  name: string;
  tone: EpicTone;
  progress: string;
  focused?: boolean;
}) {
  return (
    <RailItem
      testId={{ id: 'epic-progress-row', 'data-epic-name': name }}
      lead={<Swatch tone={tone} />}
      label={name}
      meta={progress}
      metaMono
      interactive
      focused={focused}
    />
  );
}
