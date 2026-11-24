import { useRef, type ReactNode } from 'react';
import type { InboxEvent, InboxIssue } from '../../shared/data/inbox';
import { threadFocus, type ThreadTab } from '../../shared/issue-thread';
import { useAttachToIssue } from '../data/useAttachFiles';
import { runCommand } from '../hooks/useCommands';
import type { MenuEntry } from '../hooks/useContextMenu';
import { useIssueAttachments } from '../hooks/useIssueAttachments';
import { useIssueComposer } from '../hooks/useIssueComposer';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useIssuePanel } from '../hooks/useIssuePanel';
import { useThreadEarlier } from '../hooks/useThreadEarlier';
import { useTextHighlight } from '../hooks/useTextHighlight';
import { useThreadTab } from '../hooks/useThreadTab';
import { IssuePanelLayout } from '../layouts/IssuePanelLayout';
import { Text } from '../primitives';
import { shownThreadTab } from '../view-models/issuePanel';
import { AttachmentViewerContainer } from './AttachmentViewerContainer';
import { IssueAttachmentsContainer } from './IssueAttachmentsContainer';
import { IssueDescriptionContainer } from './IssueDescriptionContainer';
import { AttachmentRefPresenter } from '../presenters/AttachmentRefPresenter';
import { IssueLabelsContainer } from './IssueLabelsContainer';
import { IssueRelatedContainer } from './IssueRelatedContainer';
import { IssueThreadContainer } from './IssueThreadContainer';
import { IssueThreadTabsContainer } from './IssueThreadTabsContainer';
import { IssueTitleContainer } from './IssueTitleContainer';

/**
 * Which panel this is: Inbox's item, or any other issue (My work, an epic,
 * search results, the issue page).
 */
export type IssuePanelView = 'needs-me' | 'issue';

interface IssuePanelContainerProps {
  view: IssuePanelView;
  /** The issue shown; none for items without one (a worklog check). */
  issueKey?: string;
  /** What the panel knows before the details load (the inbox item's issue). */
  issue?: InboxIssue;
  /** The header row, actions included. */
  header: ReactNode;
  /** Defaults to the issue's summary. */
  title?: string;
  /** Why Inbox shows it, and the item's own actions; above the description. */
  reason?: ReactNode;
  /** More entries atop an Activity change's menu (Inbox's). */
  eventMenu?: (event: InboxEvent) => MenuEntry[];
  /**
   * What put the item in Inbox: the panel opens at it, a comment on the
   * Comments tab, any other change on Activity.
   */
  focusEvent?: InboxEvent;
  /** A comment it opens at instead, by id (a search result's), highlighted. */
  focusComment?: string;
  /** Words marked wherever the panel shows them (what a search found in it). */
  highlight?: readonly string[];
  /** The tab it opens on without a `focusEvent` (a signal no longer stored: Activity). */
  startTab?: ThreadTab;
  /** The issue's own page (a tab): a wide centred column. */
  page?: boolean;
}

/**
 * One issue in the right panel: title, labels, why Inbox shows it, the
 * description, then tabs for the comment thread (its comment box in it)
 * and the activity. Without an issue (a worklog check), just the title and the reason.
 */
export function IssuePanelContainer(props: IssuePanelContainerProps) {
  const { issueKey, header, title, reason } = props;
  if (!issueKey) {
    return (
      <IssuePanelLayout
        header={header}
        title={
          <Text variant="subtitle" as="h2">
            {title ?? ''}
          </Text>
        }
        body={reason ?? null}
      />
    );
  }
  return <IssueWithDetails {...props} issueKey={issueKey} />;
}

/** The panel for a known issue. Leaving it marks it seen, so its New markers hold while it's open. */
function IssueWithDetails({
  view,
  issueKey,
  issue: known,
  header,
  title,
  reason,
  eventMenu,
  focusEvent,
  focusComment,
  highlight,
  startTab,
  page,
}: IssuePanelContainerProps & { issueKey: string }) {
  const panel = useIssuePanel(issueKey, known);
  const { data, issue, hasDetails, fetched, state, message, tabs } = panel;
  const linkFor = useIssueLinks();
  const root = useRef<HTMLDivElement>(null);
  useTextHighlight(root, highlight);
  const attachToIssue = useAttachToIssue();
  const files = useIssueAttachments(issueKey, panel.attachments);
  // An issue opens at the top, on Comments; a Inbox item at what put it
  // there, once that has drawn (scrolled only if it's out of view).
  const focus = focusComment
    ? { comment: focusComment, change: null, marked: true }
    : threadFocus(focusEvent);
  const [tab, setTab] = useThreadTab(issueKey, focus, startTab);
  const shown = shownThreadTab(tabs, tab);
  const folds = useThreadEarlier(issueKey);
  const composer = useIssueComposer({
    issueKey,
    inbox: view === 'needs-me',
    comments: panel.comments,
    mine: panel.mine,
    focusComment: focus.comment,
    onShowComments: () => setTab('comments'),
  });

  return (
    <IssuePanelLayout
      rootRef={root}
      page={page}
      header={header}
      title={
        <IssueTitleContainer
          issueKey={issueKey}
          panel={panel}
          title={title}
          page={page}
        />
      }
      labels={
        issue && (
          <IssueLabelsContainer issueKey={issueKey} issue={issue} data={data} />
        )
      }
      reason={reason}
      description={
        hasDetails && (
          // The description, and the issue's rich-text fields under it.
          <IssueDescriptionContainer
            issueKey={issueKey}
            state={state}
            message={message}
            linkFor={linkFor}
            onOpenUrl={(url) => void runCommand('app.openExternal', { url })}
            renderAttachment={(name, block) => (
              <AttachmentRefPresenter {...files.refOf()(name, block)} />
            )}
          />
        )
      }
      // Files dropped on the issue (not into its text) are attached to it.
      onDropFiles={
        data ? (dropped) => void attachToIssue(issueKey, dropped) : undefined
      }
      // On the page the rail has these.
      related={
        !page &&
        data && (
          <IssueRelatedContainer
            issueKey={issueKey}
            related={data.related}
            webLinks={data.links}
            panel
          />
        )
      }
      attachments={
        panel.attachments.length > 0 && (
          <IssueAttachmentsContainer
            attachments={panel.attachments}
            onOpen={files.openTile}
            onMenu={files.tileMenu}
          />
        )
      }
      tabs={
        tabs.length > 0 && (
          <IssueThreadTabsContainer
            tabs={tabs}
            shown={shown}
            page={page}
            onChange={setTab}
          />
        )
      }
      body={
        <IssueThreadContainer
          issueKey={issueKey}
          panel={panel}
          tab={shown}
          focus={focus}
          folds={folds}
          eventMenu={eventMenu}
          renderAttachment={(near) => (name, block) => (
            <AttachmentRefPresenter {...files.refOf(near)(name, block)} />
          )}
          // With a thread only: not while it loads, can't load or isn't stored.
          composer={fetched ? composer : undefined}
        />
      }
      viewer={
        files.viewing && (
          <AttachmentViewerContainer
            items={files.viewerItems}
            startId={files.viewing}
            onClose={files.closeViewer}
          />
        )
      }
    />
  );
}
