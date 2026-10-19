import type { Ref } from 'react';
import {
  Button,
  Divider,
  GhostButton,
  HeaderBar,
  Segmented,
  Text,
  ToolButton,
  type SegmentedOption,
} from '../primitives';

export type DryRunFilter = 'all' | 'out';

const FILTERS: SegmentedOption<DryRunFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'out', label: 'Left out' },
];

interface DryRunHeaderPresenterProps {
  count: number;
  /** "All rules · 38 checked · just now". */
  summary: string;
  /** "Apply 11 changes", "Apply 9 of 11 changes". */
  applyLabel: string;
  applyShortcut?: string;
  applyDisabled: boolean;
  onApply: () => void;
  displayOpen: boolean;
  displayButtonRef?: Ref<HTMLButtonElement>;
  onToggleDisplay: () => void;
  filter: DryRunFilter;
  onFilterChange: (filter: DryRunFilter) => void;
  onClose: () => void;
}

/**
 * `Dry run 12  All rules · 38 checked · just now ……… Display
 * Apply 11 changes ⌘↵  All | Left out | ×`: the switch last before Close.
 */
export function DryRunHeaderPresenter({
  count,
  summary,
  applyLabel,
  applyShortcut,
  applyDisabled,
  onApply,
  displayOpen,
  displayButtonRef,
  onToggleDisplay,
  filter,
  onFilterChange,
  onClose,
}: DryRunHeaderPresenterProps) {
  return (
    <HeaderBar
      sheet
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
          <Button
            variant="primary"
            shortcut={applyShortcut}
            disabled={applyDisabled}
            onClick={onApply}
          >
            {applyLabel}
          </Button>
          <Segmented
            label="Filter"
            options={FILTERS}
            value={filter}
            onChange={onFilterChange}
          />
          <Divider vertical />
          <ToolButton
            icon="close"
            size="header"
            label="Close dry run"
            shortcut="Esc"
            onClick={onClose}
          />
        </>
      }
    >
      <Text variant="viewTitle" as="h1">
        Dry run
      </Text>
      <Text variant="count">{count}</Text>
      <Text variant="meta" truncate>
        {summary}
      </Text>
    </HeaderBar>
  );
}
