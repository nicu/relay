import type { Ref } from 'react';
import {
  GhostButton,
  HeaderBar,
  Segmented,
  Text,
  type SegmentedOption,
} from '../primitives';

export type InboxFilter = 'all' | 'unread';

const FILTERS: SegmentedOption<InboxFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
];

interface InboxHeaderPresenterProps {
  count: number;
  filter: InboxFilter;
  onFilterChange: (filter: InboxFilter) => void;
  displayOpen: boolean;
  displayButtonRef?: Ref<HTMLButtonElement>;
  onToggleDisplay: () => void;
}

/**
 * `Inbox 9` … `Display` `All | Unread`: the switch last. Display has the
 * rest (Show Snoozed, Mark All, Clear).
 */
export function InboxHeaderPresenter({
  count,
  filter,
  onFilterChange,
  displayOpen,
  displayButtonRef,
  onToggleDisplay,
}: InboxHeaderPresenterProps) {
  return (
    <HeaderBar
      controls
      actions={
        <>
          <GhostButton
            icon="sliders"
            label="Display"
            popup="menu"
            pressed={displayOpen}
            buttonRef={displayButtonRef}
            onClick={onToggleDisplay}
          />
          <Segmented
            label="Filter"
            options={FILTERS}
            value={filter}
            onChange={onFilterChange}
          />
        </>
      }
    >
      <Text variant="viewTitle" as="h1">
        Inbox
      </Text>
      <Text variant="count">{count}</Text>
    </HeaderBar>
  );
}
