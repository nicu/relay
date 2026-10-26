import type { IconName } from '../primitives';
import {
  Avatar,
  ChipFaces,
  FilterBar,
  FilterCount,
  GhostButton,
  PropChip,
} from '../primitives';
import {
  IssueViewControlsPresenter,
  type IssueViewControls,
} from './IssueViewControlsPresenter';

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
  faces?: { id: string; name: string; avatarUrl?: string }[];
  /** Takes the filter away (×); none for one that lets all through. */
  onRemove?: () => void;
  removeLabel?: string;
}

interface IssueFilterBarPresenterProps {
  /** The filters in place (the assignee's always where people are filtered). */
  pills: FilterPillView[];
  /** Opens the filter menu under the pill (or `Filter`) clicked. */
  onOpen: (id: string) => void;
  addShortcut?: string;
  /** Something filters: Clear shows. */
  filtering: boolean;
  onClear: () => void;
  /** `5 of 10 issues` while filtering, else `10 issues`. */
  count: string;
  /** The list's Display, sort direction and layout switch, last, by the list. */
  controls?: IssueViewControls;
}

/**
 * The bar over a view's issues: a pill per filter in place, `Filter` (the
 * menu of every field, each a submenu of its values), Clear while it
 * filters, how many issues show, then the view's controls.
 */
export function IssueFilterBarPresenter({
  pills,
  onOpen,
  addShortcut,
  filtering,
  onClear,
  count,
  controls,
}: IssueFilterBarPresenterProps) {
  return (
    <FilterBar label="Filter issues">
      {pills.map((pill) => (
        <PropChip
          key={pill.id}
          icon={pill.faces?.length ? undefined : pill.icon}
          avatar={
            pill.faces?.length ? (
              <ChipFaces>
                {pill.faces.map((face) => (
                  <Avatar
                    key={face.id}
                    name={face.name}
                    src={face.avatarUrl}
                    size="xs"
                  />
                ))}
              </ChipFaces>
            ) : undefined
          }
          title={pill.title}
          onClick={() => onOpen(pill.id)}
          onRemove={pill.onRemove}
          removeLabel={pill.removeLabel}
        >
          {pill.text}
        </PropChip>
      ))}
      <GhostButton
        icon="filter"
        label="Filter"
        popup="menu"
        shortcut={addShortcut}
        onClick={() => onOpen('add')}
      />
      {filtering && <GhostButton label="Clear" onClick={onClear} />}
      <FilterCount>{count}</FilterCount>
      {controls && <IssueViewControlsPresenter {...controls} />}
    </FilterBar>
  );
}
