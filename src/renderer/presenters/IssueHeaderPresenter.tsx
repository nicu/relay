import { IssueKeyPresenter } from './IssueKeyPresenter';
import type { ReactNode } from 'react';
import {
  Divider,
  HeaderBar,
  HeaderItem,
  Icon,
  IssueLink,
  IssueTypeIcon,
  Pressable,
  Text,
  ToolButton,
} from '../primitives';
import { DECIDE, LEAVE, TOOL } from '../lib/headerPriority';
import type { IssueHeaderView } from '../view-models/issueHeader';
import type { IssueViewControls } from '../view-models/issuesView';
import {
  AssigneeChipPresenter,
  StatusChipPresenter,
} from './IssueLabelsPresenter';
import { DraftActionsPresenter } from './DraftActionsPresenter';
import { IssueViewControlsPresenter } from './IssueViewControlsPresenter';
import { headerPanelToggle } from './PanelTogglePresenter';
import styles from './IssueHeaderPresenter.module.css';

/**
 * One issue's header at either size (docs/ui-structure.md › One issue
 * view): `PAY › ⚡ Supplier portal › ▢ PAY-2318 ● In review  👤 You ……
 * ☆ ▷ ◷ 📎 🔗 | ↗ ⧉ ✦`. Its own page leads with the trail (project, epic,
 * parent) and ends with the rail's toggle; beside a list, the key alone,
 * and Open in tab. A draft starts with `🗑 [Publish] |`; Inbox's item puts
 * its triage (`triage`) first; an epic's page adds `| + New issue`
 * (`controls`); a peek over a rail has its way back over the row
 * (`crumb`). What doesn't fit folds into the bar's ⋯, the way out first.
 */
export function IssueHeaderPresenter({
  view,
  crumb,
  triage,
  controls,
}: {
  /** None: an Inbox item about no issue (a worklog check), its triage alone. */
  view?: IssueHeaderView;
  /** A peek's way back over a page's rail: a row of its own over the header. */
  crumb?: ReactNode;
  /** Inbox's item: its triage (`HeaderItem`s), first. */
  triage?: ReactNode;
  /** An epic's page: New issue, last before the toggle. */
  controls?: IssueViewControls;
}) {
  if (!view) return <HeaderBar testId="issue-header" dense actions={triage} />;
  const { type, labels } = view;
  const keyType = (
    <IssueTypeIcon
      testId="issue-header-type"
      kind={type.kind}
      label={type.name}
      tone={type.tone}
    />
  );
  const row = (
    <HeaderBar
      testId="issue-header"
      dense={view.size === 'peek'}
      // Under a way back it is the pane's second row: its toolbar's.
      toolbar={!!crumb}
      actions={
        <>
          {view.draft && (
            <HeaderItem priority={DECIDE}>
              <DraftActionsPresenter {...view.draft} />
            </HeaderItem>
          )}
          {triage}
          <HeaderItem priority={TOOL}>
            <ToolButton
              size="header"
              testId="issue-header-pin"
              {...view.pin.look}
              shortcut={view.pin.shortcut}
              pressed={view.pin.pinned}
              onClick={view.pin.onClick}
            />
          </HeaderItem>
          {view.timer && (
            <HeaderItem priority={DECIDE}>
              <ToolButton
                size="header"
                testId="issue-header-timer"
                icon={view.timer.running ? 'stop' : 'play'}
                label={view.timer.running ? 'Stop timer' : 'Start timer'}
                pressed={view.timer.running}
                onClick={view.timer.onToggle}
              />
            </HeaderItem>
          )}
          {view.logTime && (
            <HeaderItem priority={TOOL}>
              <ToolButton
                size="header"
                testId="issue-header-log-time"
                icon="clock"
                label="Log time"
                {...view.logTime}
              />
            </HeaderItem>
          )}
          <HeaderItem priority={TOOL}>
            <ToolButton
              size="header"
              testId="issue-header-attach"
              icon="paperclip"
              label="Attach file"
              {...view.attach}
            />
          </HeaderItem>
          <HeaderItem priority={LEAVE}>
            <ToolButton
              size="header"
              testId="issue-header-copy-link"
              icon="link"
              label="Copy link"
              {...view.copyLink}
            />
          </HeaderItem>
          <HeaderItem priority={LEAVE}>
            <>
              <Divider vertical />
              {view.openInTab && (
                <ToolButton
                  size="header"
                  testId="issue-header-open-in-tab"
                  icon="arrow-up-right"
                  label="Open in tab"
                  {...view.openInTab}
                />
              )}
              <ToolButton
                size="header"
                testId="issue-header-open-in-browser"
                icon="external"
                label="Open in browser"
                {...view.openInBrowser}
              />
            </>
          </HeaderItem>
          {view.ask && (
            <HeaderItem priority={TOOL}>
              <ToolButton
                size="header"
                testId="issue-header-ask"
                icon="sparkle"
                label="Ask the Assistant"
                {...view.ask}
              />
            </HeaderItem>
          )}
          {controls && (
            <>
              <Divider vertical />
              {/* Called, not mounted: its buttons fold one by one. */}
              {IssueViewControlsPresenter(controls)}
            </>
          )}
          {headerPanelToggle(view.panelToggle)}
        </>
      }
    >
      <span className={styles.title}>
        <nav className={styles.crumbs} aria-label="Breadcrumb">
          {view.project && (
            <Pressable
              testId="issue-header-project"
              className={styles.project}
              title={`Open ${view.project.key} in the browser`}
              onClick={view.project.onOpen}
            >
              <Text testId="issue-header-project-key" variant="meta">
                {view.project.key}
              </Text>
            </Pressable>
          )}
          {view.epic && (
            <Crumb>
              <span className={styles.fixed}>
                <IssueTypeIcon
                  testId="issue-header-epic-type"
                  kind="epic"
                  label="Epic"
                  tone={view.epic.tone}
                />
              </span>
              <span className={styles.name}>
                {view.epic.link ? (
                  <IssueLink
                    testId="issue-header-epic-link"
                    issueKey={view.epic.key}
                    face="text"
                    {...view.epic.link}
                  >
                    <Text testId="issue-header-epic" variant="meta" truncate>
                      {view.epic.name}
                    </Text>
                  </IssueLink>
                ) : (
                  <Text testId="issue-header-epic" variant="meta" truncate>
                    {view.epic.name}
                  </Text>
                )}
              </span>
            </Crumb>
          )}
          {view.parent && (
            <Crumb>
              <span className={styles.fixed}>
                <IssueLink
                  testId="issue-header-parent"
                  issueKey={view.parent.key}
                  label={view.parent.key}
                  {...view.parent.link}
                />
              </span>
            </Crumb>
          )}
          <Crumb first={!view.project}>
            {view.name && (
              <>
                <span className={styles.fixed}>{keyType}</span>
                <span className={styles.name}>
                  <Text testId="issue-header-name" variant="meta" truncate>
                    {view.name}
                  </Text>
                </span>
              </>
            )}
            <span className={styles.fixed}>
              {/* The key as every place draws one (IssueKeyPresenter): its
                  status and type before it, a header's own link. */}
              <IssueKeyPresenter
                testId="issue-header-key"
                issueKey={view.issueKey}
                keyLink={view.link}
                status={view.status}
                type={view.name ? undefined : view.type}
                header
              />
            </span>
          </Crumb>
        </nav>
        {labels && (
          <span className={styles.chips}>
            <StatusChipPresenter status={labels.status} />
            {labels.assignee && (
              <AssigneeChipPresenter assignee={labels.assignee} />
            )}
          </span>
        )}
      </span>
    </HeaderBar>
  );
  if (!crumb) return row;
  return (
    <>
      <HeaderBar testId="issue-header-crumb" dense tabs={crumb} />
      {row}
    </>
  );
}

/** A breadcrumb step: a chevron, then the step (none before the first). */
function Crumb({ first, children }: { first?: boolean; children: ReactNode }) {
  return (
    <>
      {!first && (
        <span className={styles.chevron} aria-hidden="true">
          <Icon name="chevron" size="xs" />
        </span>
      )}
      {children}
    </>
  );
}
