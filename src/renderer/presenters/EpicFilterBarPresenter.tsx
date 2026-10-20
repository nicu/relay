import type { ReactNode, Ref } from 'react';
import {
  Avatar,
  ChipFaces,
  FilterBar,
  FilterChip,
  FilterCount,
  GhostButton,
  Icon,
} from '../primitives';
import {
  IssueViewControlsPresenter,
  type IssueViewControls,
} from './IssueViewControlsPresenter';

interface EpicFilterBarPresenterProps {
  /** The people chosen; none: every issue shows (`Assignee is anyone`). */
  filter?: {
    op: string;
    faces: { id: string; name: string; avatarUrl?: string }[];
    names: string;
  };
  /** Opens the people checklist (`popover`) under the chip or Filter. */
  onChoose: () => void;
  chooseRef?: Ref<HTMLButtonElement>;
  chooseShortcut?: string;
  popover?: ReactNode;
  onClear: () => void;
  /** `5 of 10 issues` while filtering, else `10 issues`. */
  count: string;
  /** The list's Display, sort direction and layout switch, last, by the list. */
  controls: IssueViewControls;
}

/**
 * The bar over an epic's issues (reference/epic-redesign › filter bar):
 * the filter (`Assignee is any of You, Ana ×`, or `is anyone`), Clear
 * while it filters, and how many issues show.
 */
export function EpicFilterBarPresenter({
  filter,
  onChoose,
  chooseRef,
  chooseShortcut,
  popover,
  onClear,
  count,
  controls,
}: EpicFilterBarPresenterProps) {
  return (
    <FilterBar label="Filter issues">
      <FilterChip
        icon={<Icon name="person" size="sm" />}
        field="Assignee"
        op={filter ? filter.op : 'is'}
        value={
          filter ? (
            <>
              <ChipFaces>
                {filter.faces.map((face) => (
                  <Avatar
                    key={face.id}
                    name={face.name}
                    src={face.avatarUrl}
                    size="xs"
                  />
                ))}
              </ChipFaces>
              {filter.names}
            </>
          ) : (
            'anyone'
          )
        }
        valueLabel={
          chooseShortcut ? `Choose people (${chooseShortcut})` : 'Choose people'
        }
        valueRef={chooseRef}
        onValue={onChoose}
        removeLabel="Remove filter"
        onRemove={filter ? onClear : undefined}
      />
      {popover}
      {filter && <GhostButton label="Clear" onClick={onClear} />}
      <FilterCount>{count}</FilterCount>
      <IssueViewControlsPresenter {...controls} />
    </FilterBar>
  );
}
