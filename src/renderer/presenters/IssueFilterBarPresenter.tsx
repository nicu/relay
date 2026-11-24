import type { Person } from '../../shared/data/models';
import type { IconName } from '../primitives';
import {
  Avatar,
  Chip,
  ChipFaces,
  FilterBar,
  FilterCount,
  GhostButton,
  Icon,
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
  faces?: Person[];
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
    <FilterBar testId="issue-filter-bar" label="Filter issues">
      {pills.map((pill) => (
        <Chip
          variant="outlined"
          lead={
            pill.faces?.length ? (
              <ChipFaces>
                {pill.faces.map((face) => (
                  <Avatar
                    testId={{
                      id: 'issue-filter-bar-pill-face',
                      'data-person-id': face.id,
                    }}
                    key={face.id}
                    name={face.name}
                    src={face.avatarUrl}
                    size="xs"
                  />
                ))}
              </ChipFaces>
            ) : (
              pill.icon && <Icon name={pill.icon} size="sm" />
            )
          }
          testId={{ id: 'issue-filter-bar-pill', 'data-filter-id': pill.id }}
          key={pill.id}

          title={pill.title}
          onClick={() => onOpen(pill.id)}
          onRemove={pill.onRemove}
          removeLabel={pill.removeLabel}
        >
          {pill.text}
        </Chip>
      ))}
      <GhostButton
        testId="issue-filter-bar-add"
        icon="filter"
        label="Filter"
        popup="menu"
        shortcut={addShortcut}
        onClick={() => onOpen('add')}
      />
      {filtering && (
        <GhostButton
          testId="issue-filter-bar-clear"
          label="Clear"
          onClick={onClear}
        />
      )}
      <FilterCount testId="issue-filter-bar-count">{count}</FilterCount>
      {controls && <IssueViewControlsPresenter {...controls} />}
    </FilterBar>
  );
}
