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
  snoozedCount: number;
  showSnoozed: boolean;
  onToggleSnoozed: () => void;
  displayOpen: boolean;
  displayButtonRef?: Ref<HTMLButtonElement>;
  onToggleDisplay: () => void;
  /** Narrow view: Snoozed and Display show only icons; the filter is one Unread toggle. */
  compact: boolean;
  /** The ⋯ menu of inbox-wide actions. */
  moreOpen?: boolean;
  moreButtonRef?: Ref<HTMLButtonElement>;
  onOpenMore: () => void;
}

/**
 * `Needs me 9` … `Snoozed 2` `Display` `⋯` `All | Unread`; when compact,
 * `Needs me 9` … `⏰` `⚙` `⋯` `• Unread`. The filter sits right-most so it
 * stays put while the buttons before it change width.
 */
export function InboxHeaderPresenter({
  count,
  filter,
  onFilterChange,
  snoozedCount,
  showSnoozed,
  onToggleSnoozed,
  displayOpen,
  displayButtonRef,
  onToggleDisplay,
  compact,
  moreOpen,
  moreButtonRef,
  onOpenMore,
}: InboxHeaderPresenterProps) {
  return (
    <HeaderBar
      controls
      actions={
        <>
          <GhostButton
            icon="clock"
            label={`Snoozed ${snoozedCount}`}
            iconOnly={compact}
            pressed={showSnoozed}
            onClick={onToggleSnoozed}
          />
          <GhostButton
            icon="sliders"
            label="Display"
            iconOnly={compact}
            popup="dialog"
            pressed={displayOpen}
            buttonRef={displayButtonRef}
            onClick={onToggleDisplay}
          />
          <GhostButton
            icon="more"
            label="More inbox actions"
            iconOnly
            popup="menu"
            pressed={moreOpen}
            buttonRef={moreButtonRef}
            onClick={onOpenMore}
          />
          {compact ? (
            <GhostButton
              icon="dot-filled"
              label="Unread"
              pressed={filter === 'unread'}
              onClick={() =>
                onFilterChange(filter === 'unread' ? 'all' : 'unread')
              }
            />
          ) : (
            <Segmented
              variant="labels"
              label="Filter"
              options={FILTERS}
              value={filter}
              onChange={onFilterChange}
            />
          )}
        </>
      }
    >
      <Text variant="viewTitle" as="h1">
        Needs me
      </Text>
      <Text variant="count">{count}</Text>
    </HeaderBar>
  );
}
