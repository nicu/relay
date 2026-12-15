import type { Ref } from 'react';
import {
  Divider,
  Icon,
  IssueTypeIcon,
  StripTab,
  ToolButton,
  type StripTabDrag,
} from '../primitives';
import type { StripTabView } from '../view-models/tabStrip';
import styles from './TabStripPresenter.module.css';

interface TabStripPresenterProps {
  /** The pinned tabs, first, icon only (`stripGroups`). */
  pinned: StripTabView[];
  /** The rest, in order. */
  tabs: StripTabView[];
  closeLabel: string;
  /** ⌘W, for the ×'s tooltip. */
  closeShortcut?: string;
  /** ⌘T, for the +'s tooltip. */
  newShortcut?: string;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onMenu: (id: string, at?: { x: number; y: number }) => void;
  onNew: () => void;
  dragFor: (id: string) => StripTabDrag;
  stripRef: Ref<HTMLDivElement>;
}

/**
 * The title bar's tabs: pinned ones first, icon only, then the rest, which
 * shrink to their least width and then scroll sideways; + after the last.
 * The space after it drags the window.
 */
export function TabStripPresenter({
  pinned,
  tabs,
  closeLabel,
  closeShortcut,
  newShortcut,
  onSelect,
  onClose,
  onMenu,
  onNew,
  dragFor,
  stripRef,
}: TabStripPresenterProps) {
  const draw = (tab: StripTabView) => (
    <StripTab
      key={tab.id}
      testId={{
        id: 'strip-tab',
        'data-tab-id': tab.id,
        'data-pinned': tab.pinned ? 'true' : undefined,
      }}
      label={tab.label}
      tooltip={tab.tooltip}
      lead={
        'icon' in tab.lead ? (
          <Icon name={tab.lead.icon} size="row" />
        ) : (
          <IssueTypeIcon kind={tab.lead.type.kind} label={tab.lead.type.name} />
        )
      }
      active={tab.active}
      pinned={tab.pinned}
      closeLabel={closeLabel}
      closeShortcut={closeShortcut}
      onSelect={() => onSelect(tab.id)}
      onClose={tab.closable ? () => onClose(tab.id) : undefined}
      onMenu={(at) => onMenu(tab.id, at)}
      drag={dragFor(tab.id)}
    />
  );
  return (
    <div className={styles.row}>
      <div
        ref={stripRef}
        data-testid="tab-strip"
        role="tablist"
        aria-label="Tabs"
        className={styles.strip}
      >
        {pinned.map(draw)}
        {pinned.length > 0 && tabs.length > 0 && <Divider vertical />}
        {tabs.map(draw)}
      </div>
      <ToolButton
        testId="tab-strip-new"
        icon="plus"
        size="bar"
        label="New tab"
        shortcut={newShortcut}
        onClick={onNew}
      />
    </div>
  );
}
