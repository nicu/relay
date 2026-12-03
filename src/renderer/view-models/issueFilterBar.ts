// What `IssueFilterBarPresenter` draws, shaped.

import { parseIsoDate } from '../../shared/calendar';
import type { Person } from '../../shared/data/models';
import { formatShortDay } from '../../shared/format';
import type { FilterChoice } from '../../shared/issue-filters';
import { RELEASE_STANDING_LABEL } from '../../shared/release-lanes';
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

/** A value of a filter's menu, as `filterValueRows` makes it. */
export interface FilterValueRow extends FilterChoice {
  meta: string;
  metaMono?: boolean;
  header?: string;
}

/**
 * A filter value's row in its menu: what its meta says and the heading
 * over it. A release says its done of total (`3/8`), after its day while
 * it's current or next (`Fri 20 Nov · 3/8`), as the Releases page does;
 * releases are grouped under Current, Next and Shipped.
 * Others say how many issues have them.
 */
export function filterValueRows(
  choices: readonly FilterChoice[],
): FilterValueRow[] {
  return choices.map((choice, index): FilterValueRow => {
    const release = choice.release;
    if (!release) return { ...choice, meta: String(choice.count) };
    const dated =
      release.date &&
      (release.standing === 'current' || release.standing === 'next');
    const day = dated
      ? `${formatShortDay(parseIsoDate(release.date!))} · `
      : '';
    const before = choices[index - 1]?.release?.standing;
    return {
      ...choice,
      meta: `${day}${release.done}/${choice.count}`,
      metaMono: true,
      header:
        before === release.standing
          ? undefined
          : RELEASE_STANDING_LABEL[release.standing],
    };
  });
}
