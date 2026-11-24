// What `IssueFilterBarPresenter` draws, shaped.

import type { Person } from '../../shared/data/models';
import type { IconName } from '../primitives';

/**
 * A filter as a pill, like an issue's labels under its title: `Assignee:
 * You, Ana`, `Status: Construction`. Any of them opens the filter menu.
 */
export interface FilterPillView {
  id: string;
  /** "Assignee: You, Ana". */
  text: string;
  /** Tooltip ("Change the assignee filter"). */
  title: string;
  icon?: IconName;
  /** The people chosen, their faces leading the text. */
  faces?: Person[];
  /** Takes the filter away (×); none for one that lets all through. */
  onRemove?: () => void;
  removeLabel?: string;
}
