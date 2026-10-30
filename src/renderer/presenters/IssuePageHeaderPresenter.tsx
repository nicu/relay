import type { ReactNode } from 'react';
import type { EpicTone, IssueTypeKind } from '../../shared/workflow';
import {
  Button,
  Divider,
  HeaderBar,
  Icon,
  IssueLink,
  IssueTypeIcon,
  Pressable,
  Text,
  type IconName,
  type IssueLinkActions,
  ToolButton,
} from '../primitives';
import {
  IssueViewControlsPresenter,
  type IssueViewControls,
} from './IssueViewControlsPresenter';
import styles from './IssuePageHeaderPresenter.module.css';

type IssueLink = IssueLinkActions & { href: string };

interface IssuePageHeaderPresenterProps {
  /** The project's key, first; a click opens the project in the browser. */
  project: { key: string; onOpen: () => void };
  issueKey: string;
  /**
   * The issue's type ("Bug"), drawn as an icon before its key; an epic's in
   * its identity colour (`tone`).
   */
  type: { kind: IssueTypeKind; name: string; tone?: EpicTone };
  /** The issue's name before its key (an epic's page: `⚡ Payments PAY-760`). */
  name?: string;
  /** The key's link: menu, ⌘-click to the browser. */
  link: IssueLink;
  /** The epic it rolls up to; a link (to the epic's page) when `link` is set. */
  epic?: { key: string; name: string; tone: EpicTone; link?: IssueLink };
  /** A subtask's parent issue: a link to it. */
  parent?: { key: string; link: IssueLink };
  pinned: boolean;
  /** The time tracker's button; an epic's page has none. */
  timer?: boolean;
  shortcuts: {
    pin?: string;
    logTime?: string;
    attach?: string;
    copyLink?: string;
    openInTab?: string;
    openInJira?: string;
    openInAgent?: string;
  };
  onTogglePin: () => void;
  /** Log time on the issue (an epic's page has none). */
  onLogTime?: () => void;
  /** Attach files from disk. */
  onAttach?: () => void;
  onCopyLink: () => void;
  /** Open in the default outside AI app ("Open in Claude Code"). */
  openInAgent: { label: string; icon: IconName; onOpen: () => void };
  /** A preview's page: keep it in a tab. */
  onOpenInTab?: () => void;
  onOpenInJira: () => void;
  /** An epic's page: New issue, last. */
  controls?: IssueViewControls;
  /** A draft: Discard and Publish first (nothing of it is in Jira yet). */
  draft?: { onPublish: () => void; onDiscard: () => void };
}

/**
 * `ONE › ⚡ Rewards checkout › ▢ ONE-2318 ……… ☆ ◷ ▷ ✦ 🔗 | ↗ ⧉` atop an
 * issue's page; a draft's starts with `🗑 [Publish] |`; an epic's adds
 * `| + New issue` (its Display, sort and
 * layout switch are in its filter bar, by the list). The key's menu has
 * the rest (Copy key, the tab's actions).
 */
export function IssuePageHeaderPresenter({
  project,
  issueKey,
  type,
  name,
  link,
  epic,
  parent,
  pinned,
  timer = true,
  shortcuts,
  onTogglePin,
  onLogTime,
  onAttach,
  onCopyLink,
  openInAgent,
  onOpenInTab,
  onOpenInJira,
  controls,
  draft,
}: IssuePageHeaderPresenterProps) {
  return (
    <HeaderBar
      actions={
        <>
          {draft && (
            <>
              <ToolButton
                size="header"
                icon="trash"
                label="Discard draft"
                onClick={draft.onDiscard}
              />
              <Button variant="primary" size="sm" onClick={draft.onPublish}>
                Publish
              </Button>
              <Divider vertical />
            </>
          )}
          <ToolButton
            size="header"
            icon={pinned ? 'star-filled' : 'star'}
            tone={pinned ? 'pin' : undefined}
            label={pinned ? 'Unpin' : 'Pin'}
            shortcut={shortcuts.pin}
            pressed={pinned}
            onClick={onTogglePin}
          />
          {onLogTime && (
            <ToolButton
              size="header"
              icon="clock"
              label="Log time"
              shortcut={shortcuts.logTime}
              onClick={onLogTime}
            />
          )}
          {onAttach && (
            <ToolButton
              size="header"
              icon="paperclip"
              label="Attach file"
              shortcut={shortcuts.attach}
              onClick={onAttach}
            />
          )}
          {timer && (
            <ToolButton
              size="header"
              icon="play"
              label="Start timer (coming soon)"
              disabled
            />
          )}
          <ToolButton
            size="header"
            icon={openInAgent.icon}
            label={openInAgent.label}
            shortcut={shortcuts.openInAgent}
            onClick={openInAgent.onOpen}
          />
          <ToolButton
            size="header"
            icon="link"
            label="Copy link"
            shortcut={shortcuts.copyLink}
            onClick={onCopyLink}
          />
          <Divider vertical />
          {onOpenInTab && (
            <ToolButton
              size="header"
              icon="arrow-up-right"
              label="Open in tab"
              shortcut={shortcuts.openInTab}
              onClick={onOpenInTab}
            />
          )}
          <ToolButton
            size="header"
            icon="external"
            label="Open in browser"
            shortcut={shortcuts.openInJira}
            onClick={onOpenInJira}
          />
          {controls && (
            <>
              <Divider vertical />
              {/* Called, not mounted: its buttons fold one by one. */}
              {IssueViewControlsPresenter(controls)}
            </>
          )}
        </>
      }
    >
      <nav className={styles.crumbs} aria-label="Breadcrumb">
        <Pressable
          className={styles.project}
          title={`Open ${project.key} in the browser`}
          onClick={project.onOpen}
        >
          <Text variant="meta">{project.key}</Text>
        </Pressable>
        {epic && (
          <Crumb>
            <span className={styles.fixed}>
              <IssueTypeIcon kind="epic" label="Epic" tone={epic.tone} />
            </span>
            <span className={styles.name}>
              {epic.link ? (
                <IssueLink issueKey={epic.key} face="text" {...epic.link}>
                  <Text variant="meta" truncate>
                    {epic.name}
                  </Text>
                </IssueLink>
              ) : (
                <Text variant="meta" truncate>
                  {epic.name}
                </Text>
              )}
            </span>
          </Crumb>
        )}
        {parent && (
          <Crumb>
            <span className={styles.fixed}>
              <IssueLink issueKey={parent.key} {...parent.link} />
            </span>
          </Crumb>
        )}
        <Crumb>
          {name && (
            <>
              <span className={styles.fixed}>
                <IssueTypeIcon
                  kind={type.kind}
                  label={type.name}
                  tone={type.tone}
                />
              </span>
              <span className={styles.name}>
                <Text variant="meta" truncate>
                  {name}
                </Text>
              </span>
            </>
          )}
          <span className={styles.fixed}>
            <IssueLink
              issueKey={issueKey}
              lead={
                name ? undefined : (
                  <IssueTypeIcon
                    kind={type.kind}
                    label={type.name}
                    tone={type.tone}
                  />
                )
              }
              {...link}
            />
          </span>
        </Crumb>
      </nav>
    </HeaderBar>
  );
}

/** A breadcrumb step after the first: a chevron, then the step. */
function Crumb({ children }: { children: ReactNode }) {
  return (
    <>
      <span className={styles.chevron} aria-hidden="true">
        <Icon name="chevron" size="xs" />
      </span>
      {children}
    </>
  );
}
