import type { ComponentProps, ReactNode, Ref } from 'react';
import type { EpicTone, IssueTypeKind } from '../../shared/workflow';
import {
  Divider,
  GhostButton,
  HeaderBar,
  Icon,
  IssueLink,
  IssueTypeIcon,
  Pressable,
  Text,
  type IssueLinkActions,
  ToolButton,
} from '../primitives';
import { SortDirectionPresenter } from './SortDirectionPresenter';
import {
  ViewModeSwitchPresenter,
  type IssuesViewMode,
} from './ViewModeSwitchPresenter';
import styles from './IssuePageHeaderPresenter.module.css';

type IssueLink = IssueLinkActions & { href: string };

/** An epic's page: its issues' view controls, as My work's header has them. */
export interface IssuePageHeaderView {
  displayOpen: boolean;
  displayButtonRef?: Ref<HTMLButtonElement>;
  onToggleDisplay: () => void;
  sort: ComponentProps<typeof SortDirectionPresenter>;
  mode: IssuesViewMode;
  onModeChange: (mode: IssuesViewMode) => void;
  /** New issue in this epic. */
  onNewIssue?: () => void;
  newIssueShortcut?: string;
}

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
    copyLink?: string;
    openInTab?: string;
    openInJira?: string;
  };
  onTogglePin: () => void;
  /** Log time on the issue (an epic's page has none). */
  onLogTime?: () => void;
  onCopyLink: () => void;
  onMore: () => void;
  moreOpen: boolean;
  moreRef?: React.Ref<HTMLButtonElement>;
  /** A preview's page: keep it in a tab. */
  onOpenInTab?: () => void;
  onOpenInJira: () => void;
  /** Display, sort direction and the list/board switch, after a divider. */
  view?: IssuePageHeaderView;
}

/**
 * `ONE › ⚡ Rewards checkout › ▢ ONE-2318 ……… ☆ ▷ 🔗 ⋯ | ↗` atop an issue's
 * page; an epic's adds `| Display ⇅ ☰▦` for its issues.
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
  onCopyLink,
  onMore,
  moreOpen,
  moreRef,
  onOpenInTab,
  onOpenInJira,
  view,
}: IssuePageHeaderPresenterProps) {
  return (
    <HeaderBar
      actions={
        <>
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
            icon="link"
            label="Copy link"
            shortcut={shortcuts.copyLink}
            onClick={onCopyLink}
          />
          <ToolButton
            size="header"
            icon="more"
            label="More"
            popup
            expanded={moreOpen}
            buttonRef={moreRef}
            onClick={onMore}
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
          {view && (
            <>
              <Divider vertical />
              {view.onNewIssue && (
                <GhostButton
                  icon="plus"
                  label="New issue"
                  shortcut={view.newIssueShortcut}
                  onClick={view.onNewIssue}
                />
              )}
              <GhostButton
                icon="sliders"
                label="Display"
                popup="dialog"
                pressed={view.displayOpen}
                buttonRef={view.displayButtonRef}
                onClick={view.onToggleDisplay}
              />
              <SortDirectionPresenter {...view.sort} />
              <ViewModeSwitchPresenter
                mode={view.mode}
                timeline
                onChange={view.onModeChange}
              />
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
