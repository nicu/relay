import type { SortDirection } from '../../shared/issue-display';
import { GhostButton } from '../primitives';

/**
 * Beside Display: the view's ordering ascending or descending; a click
 * reverses it. `ordering`: what it sorts by ("Updated").
 */
export function SortDirectionPresenter({
  ordering,
  direction,
  shortcut,
  onToggle,
}: {
  ordering: string;
  direction: SortDirection;
  shortcut?: string;
  onToggle: () => void;
}) {
  return (
    <GhostButton
      icon={direction === 'asc' ? 'sort-asc' : 'sort-desc'}
      label={`${ordering}, ${
        direction === 'asc' ? 'ascending' : 'descending'
      }: reverse`}
      iconOnly
      shortcut={shortcut}
      onClick={onToggle}
    />
  );
}
