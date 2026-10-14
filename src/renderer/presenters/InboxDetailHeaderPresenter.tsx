import type { ReactNode, Ref } from 'react';
import type { StatusKind } from '../../shared/workflow';
import {
  Divider,
  HeaderBar,
  IssueLink,
  IssueTypeIcon,
  StatusIcon,
  Text,
  ToolButton,
  type IconName,
  type IssueLinkActions,
} from '../primitives';
import type { IssueTypeView } from '../view/issueShape';
import styles from './InboxDetailHeaderPresenter.module.css';

/** The item's actions; shortcuts are labels for the tooltips. */
export interface InboxDetailHeaderActions {
  /** The item is unread now, so the button offers "Mark read". */
  unread: boolean;
  onToggleRead: () => void;
  onSnooze: () => void;
  onDone: () => void;
  onDismiss: () => void;
  /** The item's other actions, in a menu under the ⋯ button. */
  onMore?: () => void;
  /** Opens the item's issue on its own page, in a tab. */
  onOpenInTab?: () => void;
  onOpenInJira?: () => void;
  shortcuts: {
    toggleRead?: string;
    snooze?: string;
    done?: string;
    dismiss?: string;
    openInTab?: string;
    openInJira?: string;
  };
}

/** A header button other views put in place of the inbox actions. */
export interface DetailHeaderTool {
  icon: IconName;
  label: string;
  shortcut?: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

interface InboxDetailHeaderPresenterProps {
  issueKey: string;
  /**
   * Drawn instead of the status, key and status name (an epic page's
   * `Epic | KEY` switch).
   */
  lead?: ReactNode;
  status?: { kind: StatusKind; name: string };
  /** The issue's type, drawn as an icon before the key. */
  type?: IssueTypeView;
  keyLink?: IssueLinkActions & { href: string };
  /** The inbox item's actions; `tools` replaces them (a dry run's). */
  actions?: InboxDetailHeaderActions;
  tools?: DetailHeaderTool[];
  /** Opens the issue in Jira, after a divider. Defaults to `actions`'. */
  onOpenInJira?: () => void;
  openInJiraShortcut?: string;
  /** The snooze menu is showing: the button reads as pressed. */
  snoozeOpen?: boolean;
  /** Wraps the Snooze button; the menu opens under it. */
  snoozeRef?: Ref<HTMLSpanElement>;
  /** The ⋯ menu is showing. */
  moreOpen?: boolean;
  /** Wraps the ⋯ button; its menu opens under it. */
  moreRef?: Ref<HTMLSpanElement>;
  /**
   * Too narrow for every button: Mark read, Open in tab and Open in browser
   * leave the row (the container lists them under ⋯ instead), and so does
   * the status name (the labels under the title still show it).
   */
  compact?: boolean;
  /** The header row, for the container to measure. */
  headerRef?: Ref<HTMLDivElement>;
}

/**
 * `● ONE-2318 Changes requested ……… ○ ◷ ✓ ⊘ ⋯ | ↗` atop the detail panel;
 * compact, `● ONE-2318 ……… ◷ ✓ ⊘ ⋯`. The buttons always fit: past that,
 * the key itself shortens.
 */
export function InboxDetailHeaderPresenter({
  issueKey,
  lead,
  status,
  type,
  keyLink,
  actions,
  tools,
  onOpenInJira = actions?.onOpenInJira,
  openInJiraShortcut = actions?.shortcuts.openInJira,
  snoozeOpen,
  snoozeRef,
  moreOpen,
  moreRef,
  compact,
  headerRef,
}: InboxDetailHeaderPresenterProps) {
  const openInJira = !compact && onOpenInJira;
  return (
    <HeaderBar dense barRef={headerRef}>
      {lead}
      {!lead && status && <StatusIcon kind={status.kind} />}
      {!lead && (
        <span className={styles.key}>
          {type && <IssueTypeIcon kind={type.kind} label={type.name} />}
          <Text variant="issueKey" truncate>
            {keyLink ? (
              <IssueLink issueKey={issueKey} {...keyLink} />
            ) : (
              issueKey
            )}
          </Text>
        </span>
      )}
      {!lead && status && !compact && (
        <span className={styles.status}>
          <Text variant="meta">{status.name}</Text>
        </span>
      )}
      <span className={styles.actions}>
        {tools?.map((tool) => (
          <ToolButton
            key={tool.label}
            size="header"
            icon={tool.icon}
            label={tool.label}
            shortcut={tool.shortcut}
            pressed={tool.pressed}
            disabled={tool.disabled}
            onClick={tool.onClick}
          />
        ))}
        {!tools && actions && (
          <>
            {!compact && (
              <ToolButton
                size="header"
                icon={actions.unread ? 'dot-hollow' : 'dot-filled'}
                label={actions.unread ? 'Mark read' : 'Mark unread'}
                shortcut={actions.shortcuts.toggleRead}
                onClick={actions.onToggleRead}
              />
            )}
            <span ref={snoozeRef} className={styles.anchor}>
              <ToolButton
                size="header"
                icon="snooze"
                label="Snooze"
                shortcut={actions.shortcuts.snooze}
                popup
                expanded={!!snoozeOpen}
                onClick={actions.onSnooze}
              />
            </span>
            <ToolButton
              size="header"
              icon="check-circle"
              label="Done"
              shortcut={actions.shortcuts.done}
              onClick={actions.onDone}
            />
            <ToolButton
              size="header"
              icon="circle-slash"
              label="Not mine"
              shortcut={actions.shortcuts.dismiss}
              onClick={actions.onDismiss}
            />
            {actions.onMore && (
              <span ref={moreRef} className={styles.anchor}>
                <ToolButton
                  size="header"
                  icon="more"
                  label="More actions"
                  popup
                  expanded={!!moreOpen}
                  onClick={actions.onMore}
                />
              </span>
            )}
          </>
        )}
        {!compact && actions?.onOpenInTab && (
          <>
            <Divider vertical />
            <ToolButton
              size="header"
              icon="arrow-up-right"
              label="Open in tab"
              shortcut={actions.shortcuts.openInTab}
              onClick={actions.onOpenInTab}
            />
          </>
        )}
        {openInJira && (
          <>
            {!actions?.onOpenInTab && <Divider vertical />}
            <ToolButton
              icon="external"
              label="Open in browser"
              shortcut={openInJiraShortcut}
              onClick={openInJira}
            />
          </>
        )}
      </span>
    </HeaderBar>
  );
}
