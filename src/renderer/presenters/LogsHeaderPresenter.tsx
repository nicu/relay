import type { Ref } from 'react';
import {
  GhostButton,
  HeaderBar,
  Segmented,
  Text,
  type SegmentedOption,
} from '../primitives';

export type LogsGrouping = 'scope' | 'flat';

const GROUPINGS: SegmentedOption<LogsGrouping>[] = [
  { value: 'scope', label: 'By scope' },
  { value: 'flat', label: 'Flat' },
];

/** The Logs page's header: `Logs 120` … Clear, View, `By scope | Flat`. */
export function LogsHeaderPresenter({
  count,
  status,
  clearShortcut,
  onClear,
  menuOpen,
  menuButtonRef,
  onOpenMenu,
  grouping,
  onGroupingChange,
}: {
  count: number;
  /** What the filters hide (`Info and above · 2 scopes hidden`). */
  status?: string;
  clearShortcut?: string;
  onClear: () => void;
  menuOpen: boolean;
  menuButtonRef: Ref<HTMLButtonElement>;
  onOpenMenu: () => void;
  grouping: LogsGrouping;
  onGroupingChange: (grouping: LogsGrouping) => void;
}) {
  return (
    <HeaderBar
      controls
      actions={
        <>
          {status && <Text variant="meta">{status}</Text>}
          <GhostButton
            icon="trash"
            label="Clear"
            shortcut={clearShortcut}
            onClick={onClear}
          />
          <GhostButton
            icon="sliders"
            label="View"
            popup="menu"
            pressed={menuOpen}
            buttonRef={menuButtonRef}
            onClick={onOpenMenu}
          />
          <Segmented
            label="Group logs"
            options={GROUPINGS}
            value={grouping}
            onChange={onGroupingChange}
          />
        </>
      }
    >
      <Text variant="viewTitle" as="h1">
        Logs
      </Text>
      <Text variant="count">{count}</Text>
    </HeaderBar>
  );
}
