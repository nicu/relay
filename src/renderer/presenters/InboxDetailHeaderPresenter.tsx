import type { ReactNode, Ref } from 'react';
import type { StatusKind } from '../../shared/workflow';
import {
  Divider,
  HeaderBar,
  HeaderItem,
  IssueLink,
  IssueTypeIcon,
  StatusIcon,
  Text,
  ToolButton,
  type IconName,
  type IssueLinkActions,
} from '../primitives';
import type { IssueTypeView } from '../view-models/issueRow';
import {
  AskAssistantPresenter,
  type AskAssistant,
} from './AskAssistantPresenter';
import {
  DraftActionsPresenter,
  type DraftActions,
} from './DraftActionsPresenter';
import styles from './InboxDetailHeaderPresenter.module.css';

/** The item's actions; shortcuts are labels for the tooltips. */
export interface InboxDetailHeaderActions {
  /** What the read toggle offers: the other state. */
  read: { icon: IconName; label: string };
  onToggleRead: () => void;
  onSnooze: () => void;
  onDone: () => void;
  onDismiss: () => void;
  /** Starts a rule that hides changes like the item's. */
  onHideLikeThis?: () => void;
  shortcuts: {
    toggleRead?: string;
    snooze?: string;
    done?: string;
    dismiss?: string;
  };
}

/**
 * Which buttons stay longest as the header narrows (lower folds into its
 * ⋯ first): a draft's Publish and Discard, Done and Not mine, then read
 * and Snooze, then the issue's tools, and the way out (Copy link, Open in
 * tab, Open in browser) first.
 */
export const LEAVE = 0;
export const TOOL = 1;
const TRIAGE = 2;
export const DECIDE = 3;

/** A header button: an issue's Log time, Copy link. */
export interface DetailHeaderTool {
  /** How long it stays as the header narrows (`LEAVE`: folds first). */
  priority?: number;
  icon: IconName;
  label: string;
  shortcut?: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

/** Open in tab and Open in browser, after a divider at the row's end. */
export interface DetailHeaderLeave {
  onOpenInTab?: () => void;
  openInTabShortcut?: string;
  onOpenInJira?: () => void;
  openInJiraShortcut?: string;
}

interface InboxDetailHeaderPresenterProps extends DetailHeaderLeave {
  /**
   * The side panel's `Issue | ✦ Assistant` switch: alone in the header, the
   * issue and its buttons on the toolbar row under it, as the Assistant's.
   */
  sideSwitch?: ReactNode;
  /** ✦ Ask the Assistant, leftmost; none while no model is set up. */
  assistant?: AskAssistant;
  issueKey: string;
  status?: { kind: StatusKind; name: string };
  /** The issue's type, drawn as an icon before the key. */
  type?: IssueTypeView;
  keyLink?: IssueLinkActions & { href: string };
  /** The inbox item's triage, first. */
  actions?: InboxDetailHeaderActions;
  /** The issue's own buttons, after the triage. */
  tools?: DetailHeaderTool[];
  /** A draft: Discard and Publish first. */
  draft?: DraftActions;
  /** The snooze menu is showing: the button reads as pressed. */
  snoozeOpen?: boolean;
  /** Wraps the Snooze button; the menu opens under it. */
  snoozeRef?: Ref<HTMLSpanElement>;
}

/**
 * `✦ ● ONE-2318 Changes requested ……… ○ ◷ ✓ ⊘ ⌁ 🔗 | ↗ ⧉` atop a side
 * panel: ✦ Ask the Assistant, the issue, then a draft's `🗑 [Publish] |`, the item's triage (Inbox), the
 * issue’s tools, then the way out.
 * What doesn't fit folds into the bar's ⋯. With the side panel's switch,
 * that row is the toolbar under a header holding only the switch.
 */
export function InboxDetailHeaderPresenter({
  sideSwitch,
  assistant,
  issueKey,
  status,
  type,
  keyLink,
  actions,
  tools,
  draft,
  snoozeOpen,
  snoozeRef,
  ...leave
}: InboxDetailHeaderPresenterProps) {
  const row = (
    <HeaderBar
      testId="inbox-detail-header"
      dense={!sideSwitch}
      toolbar={!!sideSwitch}
      start={assistant && <AskAssistantPresenter {...assistant} />}
      actions={
        <>
          {draft && (
            <HeaderItem priority={DECIDE}>
              <DraftActionsPresenter {...draft} />
            </HeaderItem>
          )}
          {actions && (
            <>
              <HeaderItem priority={TRIAGE}>
                <ToolButton
                  size="header"
                  testId="inbox-detail-toggle-read"
                  icon={actions.read.icon}
                  label={actions.read.label}
                  shortcut={actions.shortcuts.toggleRead}
                  onClick={actions.onToggleRead}
                />
              </HeaderItem>
              <HeaderItem priority={TRIAGE}>
                <span ref={snoozeRef} className={styles.anchor}>
                  <ToolButton
                    size="header"
                    testId="inbox-detail-snooze"
                    icon="snooze"
                    label="Snooze"
                    shortcut={actions.shortcuts.snooze}
                    popup
                    expanded={!!snoozeOpen}
                    onClick={actions.onSnooze}
                  />
                </span>
              </HeaderItem>
              <HeaderItem priority={DECIDE}>
                <ToolButton
                  size="header"
                  testId="inbox-detail-done"
                  icon="check-circle"
                  label="Done"
                  shortcut={actions.shortcuts.done}
                  onClick={actions.onDone}
                />
              </HeaderItem>
              <HeaderItem priority={DECIDE}>
                <ToolButton
                  size="header"
                  testId="inbox-detail-dismiss"
                  icon="circle-slash"
                  label="Not mine"
                  shortcut={actions.shortcuts.dismiss}
                  onClick={actions.onDismiss}
                />
              </HeaderItem>
              {actions.onHideLikeThis && (
                <HeaderItem priority={TOOL}>
                  <ToolButton
                    size="header"
                    testId="inbox-detail-hide-like-this"
                    icon="rule"
                    label="Hide changes like this…"
                    onClick={actions.onHideLikeThis}
                  />
                </HeaderItem>
              )}
            </>
          )}
          {tools?.map(({ priority = TOOL, ...tool }) => (
            <HeaderItem key={tool.label} priority={priority}>
              <ToolButton
                testId={{ id: 'inbox-detail-tool', 'data-tool': tool.label }}
                size="header"
                {...tool}
              />
            </HeaderItem>
          ))}
          <HeaderItem priority={LEAVE}>
            <DetailHeaderLeaveButtons {...leave} />
          </HeaderItem>
        </>
      }
    >
      {status && (
        <StatusIcon testId="inbox-detail-status-icon" kind={status.kind} />
      )}
      <span className={styles.key}>
        {type && (
          <IssueTypeIcon
            testId="inbox-detail-type"
            kind={type.kind}
            label={type.name}
          />
        )}
        <Text testId="inbox-detail-key" variant="issueKey" truncate>
          {keyLink ? (
            <IssueLink
              testId="inbox-detail-key-link"
              issueKey={issueKey}
              {...keyLink}
            />
          ) : (
            issueKey
          )}
        </Text>
      </span>
      {status && (
        <span className={styles.status}>
          <Text testId="inbox-detail-status" variant="meta">
            {status.name}
          </Text>
        </span>
      )}
    </HeaderBar>
  );
  if (!sideSwitch) return row;
  return (
    <>
      <HeaderBar testId="inbox-detail-switch" dense tabs={sideSwitch} />
      {row}
    </>
  );
}

/** `| ↗ ⧉`: Open in tab, Open in browser, after a divider. */
export function DetailHeaderLeaveButtons({
  onOpenInTab,
  openInTabShortcut,
  onOpenInJira,
  openInJiraShortcut,
}: DetailHeaderLeave) {
  if (!onOpenInTab && !onOpenInJira) return null;
  return (
    <>
      <Divider vertical />
      {onOpenInTab && (
        <ToolButton
          size="header"
          testId="detail-header-open-in-tab"
          icon="arrow-up-right"
          label="Open in tab"
          shortcut={openInTabShortcut}
          onClick={onOpenInTab}
        />
      )}
      {onOpenInJira && (
        <ToolButton
          size="header"
          testId="detail-header-open-in-browser"
          icon="external"
          label="Open in browser"
          shortcut={openInJiraShortcut}
          onClick={onOpenInJira}
        />
      )}
    </>
  );
}
