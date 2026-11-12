import type { Ref } from 'react';
import type { IssueTypeKind } from '../../shared/workflow';
import {
  Divider,
  Icon,
  IssueTypeIcon,
  StripTab,
  ToolButton,
  type IconName,
  type StripTabDrag,
} from '../primitives';
import styles from './TabStripPresenter.module.css';

/** One tab as the strip draws it. */
export interface StripTabView {
  id: string;
  label: string;
  tooltip: string;
  /** An issue's page shows its type; any other page its icon. */
  lead: { icon: IconName } | { type: { kind: IssueTypeKind; name: string } };
  pinned: boolean;
  active: boolean;
}

interface TabStripPresenterProps {
  tabs: StripTabView[];
  closeLabel: string;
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
  tabs,
  closeLabel,
  newShortcut,
  onSelect,
  onClose,
  onMenu,
  onNew,
  dragFor,
  stripRef,
}: TabStripPresenterProps) {
  const pinned = tabs.filter((tab) => tab.pinned);
  const rest = tabs.filter((tab) => !tab.pinned);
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
      onSelect={() => onSelect(tab.id)}
      onClose={() => onClose(tab.id)}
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
        {pinned.length > 0 && rest.length > 0 && <Divider vertical />}
        {rest.map(draw)}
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
