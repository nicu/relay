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
import { IssuePanelSectionsLayout } from '../layouts/IssuePanelSectionsLayout';
import { Loader, Text } from '../primitives';
import { useIssueDetails } from '../data/useIssueDetails';
import { useIssueHeader } from '../hooks/useIssueHeader';
import { useIssueKeys } from '../hooks/useIssueKeys';
import { useIssueLabels } from '../hooks/useIssueLabels';
import { useIssueLookup } from '../hooks/useIssueLookup';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { IssueHeaderPresenter } from '../presenters/IssueHeaderPresenter';
import { IssueLabelsPresenter } from '../presenters/IssueLabelsPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import type { IssueSize } from '../view-models/issueHeader';
import { issueUnavailable } from '../view-models/issuePanel';
import { shownThreadTab } from '../view-models/issuePanel';
import { AttachmentViewerContainer } from './AttachmentViewerContainer';
import { IssueAttachmentsContainer } from './IssueAttachmentsContainer';
import { IssueDescriptionContainer } from './IssueDescriptionContainer';
import { AttachmentRefPresenter } from '../presenters/AttachmentRefPresenter';
import { HandoverReasonContainer } from './HandoverReasonContainer';
import { IssueRailSectionsContainer } from './IssueRailSectionsContainer';
import { IssueThreadContainer } from './IssueThreadContainer';
import { IssueThreadTabsContainer } from './IssueThreadTabsContainer';
import { IssueTitleContainer } from './IssueTitleContainer';

interface IssuePanelContainerProps {
  /** Beside a list (a peek, a split page's item) or as its own page. */
  size: IssueSize;
  /** The issue shown; none for items without one (a worklog check). */
  issueKey?: string;
  /** What the panel knows before the details load (the inbox item's issue). */
  issue?: InboxIssue;
  /** Defaults to the issue's summary. */
  title?: string;
  /** A peek's way back over a page's rail, over the header. */
  crumb?: ReactNode;
  /** Inbox's item: its triage, first in the header (`InboxTriagePresenter`). */
  triage?: ReactNode;
  /** Why it's here (Inbox's reason, a draft's, Standup's line); above the description, before whom it blocks. */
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
}

/**
 * One issue at either size (docs/ui-structure.md › One issue view): the one
 * header (`useIssueHeader`), then title, chips (a peek's; its page has the
 * rail), why it's here, the description, then tabs for the comment thread
 * (its comment box in it) and the activity. Not stored yet: looked up in
 * Jira under the same header, the loader, else why it isn't there. Without
 * an issue (a worklog check), just the triage, the title and the reason.
 */
export function IssuePanelContainer(props: IssuePanelContainerProps) {
  const { issueKey, title, reason, triage } = props;
  if (!issueKey) {
    return (
      <IssuePanelLayout
        header={<IssueHeaderPresenter triage={triage} />}
        title={
          <Text variant="subtitle" as="h2">
            {title ?? ''}
          </Text>
        }
        body={reason ?? null}
      />
    );
  }
  return <IssueLoaded {...props} issueKey={issueKey} />;
}

/** The header at once; the issue once it's stored, else why not. */
function IssueLoaded(props: IssuePanelContainerProps & { issueKey: string }) {
  const { size, issueKey, issue: known, crumb, triage } = props;
  const details = useIssueDetails(issueKey);
  const view = useIssueHeader(issueKey, { size, known });
  const header = (
    <IssueHeaderPresenter view={view} crumb={crumb} triage={triage} />
  );
  // Not stored and nothing fetching it: looked up in Jira; why it isn't
  // here once that's known. Inbox's item draws what it knows meanwhile.
  const failed = useIssueLookup(issueKey, details);
  const phase = useLoaderVisible(
    !details.data && !failed && !known,
    `issue:${issueKey}`,
  );
  const full = size === 'full';
  if (!details.data && !known) {
    return (
      <IssuePanelLayout
        page={full}
        header={header}
        title={null}
        body={
          failed ? (
            <MessagePresenter {...issueUnavailable(issueKey, failed)} />
          ) : (
            phase === 'loader' && (
              <Loader
                size={full ? 'page' : 'panel'}
                label="Loading issue…"
                detail={full ? 'Fetching from Jira' : undefined}
              />
            )
          )
        }
      />
    );
  }
  return <IssueWithDetails {...props} header={header} />;
}

/** The panel for a known issue. Leaving it marks it seen, so its New markers hold while it's open. */
function IssueWithDetails({
  size,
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
}: IssuePanelContainerProps & { issueKey: string; header: ReactNode }) {
  const page = size === 'full';
  const panel = useIssuePanel(issueKey, known);
  const { data, issue, hasDetails, fetched, state, message, tabs } = panel;
  const labels = useIssueLabels(issueKey, issue, data, { palette: true });
  const onKeyDown = useIssueKeys(issueKey);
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
    comments: panel.comments,
    mine: panel.mine,
    focusComment: focus.comment,
    onShowComments: () => setTab('comments'),
  });

  return (
    <IssuePanelLayout
      rootRef={root}
      onKeyDown={onKeyDown}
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
      // Its page has the rail (and the header its status and assignee);
      // beside a list, every chip under the title.
      labels={!page && labels && <IssueLabelsPresenter view={labels} />}
      // The place's own reason, then whom it blocks, wherever it's shown.
      reason={
        <>
          {reason}
          <HandoverReasonContainer issueKey={issueKey} />
        </>
      }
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
      // The rail's sections, as the page's rail has them (its Details are
      // the chips here); on the page the rail has these.
      related={
        !page &&
        data && (
          <IssueRailSectionsContainer
            issueKey={issueKey}
            data={data}
            fields={[]}
            related
            layout={IssuePanelSectionsLayout}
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
