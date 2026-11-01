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
 * `Inbox 9` … `View` `All | Unread`: the switch last. View has the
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
      testId="inbox-header"
      controls
      actions={
        <>
          <GhostButton
            testId="inbox-header-view"
            icon="sliders"
            label="View"
            popup="menu"
            pressed={displayOpen}
            buttonRef={displayButtonRef}
            onClick={onToggleDisplay}
          />
          <Segmented
            testId="inbox-header-filter"
            label="Filter"
            options={FILTERS}
            value={filter}
            onChange={onFilterChange}
          />
        </>
      }
    >
      <Text testId="inbox-title" variant="viewTitle" as="h1">
        Inbox
      </Text>
      <Text testId="inbox-count" variant="count">
        {count}
      </Text>
    </HeaderBar>
  );
}
