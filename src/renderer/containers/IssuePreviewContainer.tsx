import { useEffect } from 'react';
import { useIssueDetails } from '../data/useIssueDetails';
import { runCommand } from '../hooks/useCommands';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useNow } from '../hooks/useNow';
import { useStore } from '../hooks/useStore';
import {
  closePreview,
  holdPreview,
  releasePreview,
  useIssuePreview,
  type IssuePreviewTarget,
} from '../hooks/useIssuePreview';
import { useIssueTools } from '../hooks/useIssueTools';
import { InboxDetailHeaderPresenter } from '../presenters/InboxDetailHeaderPresenter';
import { IssuePreviewPresenter } from '../presenters/IssuePreviewPresenter';
import { ProsePresenter } from '../presenters/ProsePresenter';
import { markdownBlocks } from '../view-models/prose';
import { ThreadEntryPresenter } from '../presenters/ThreadEntryPresenter';
import { Popover, Text } from '../primitives';
import { commentEntryView } from '../view-models/activityEntry';
import { issueTypeView } from '../view-models/issueRow';
import { IssueLabelsContainer } from './IssueLabelsContainer';
import { plural } from '../../shared/format';
import { statusKind } from '../../shared/workflow';

/**
 * The window's issue preview: hovering a key in text (a comment, a
 * description, an answer, a banner) for a moment shows that issue in a
 * frosted popover by it (`previewIssue`): its side panel's toolbar, its title, its panel's chips
 * (each opens its field's menu, as there), its description and its latest
 * comment. It reads the issue's details, never marks it seen. One per
 * window, mounted beside the menus.
 */
export function IssuePreviewContainer() {
  const target = useIssuePreview();
  // A key pressed or the window left: gone. Escape is the preview's, before
  // anything underneath sees it (a list's selection, a search field), as a
  // popup's (`useDismiss`); any other key closes it and carries on.
  useEffect(() => {
    if (!target) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
      }
      closePreview();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', closePreview);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', closePreview);
    };
  }, [target]);
  if (!target) return null;
  return <IssuePreview key={target.key} target={target} />;
}

function IssuePreview({ target }: { target: IssuePreviewTarget }) {
  const read = useIssueDetails(target.key);
  const details = read.data;
  const linkFor = useIssueLinks();
  const now = useNow();
  const me = useStore('jira.connection');
  const { onOpenInTab, onOpenInJira, ...tools } = useIssueTools(
    target.key,
    'preview',
  );
  // The way out leaves the preview behind.
  const leave = {
    onOpenInTab: onOpenInTab && (() => (closePreview(), onOpenInTab())),
    onOpenInJira: onOpenInJira && (() => (closePreview(), onOpenInJira())),
  };
  // While it's read (a key not opened yet): the key, and the loader under it.
  const phase = useLoaderVisible(read.status === 'loading' && !details);
  if (!details) {
    if (phase !== 'loader') return null;
    return (
      <Popover
        testId="issue-preview-popover"
        label={`${target.key} preview`}
        anchor={{ element: target.element, align: 'start' }}
        onDismiss={closePreview}
        wide
        flush
      >
        <IssuePreviewPresenter
          header={
            <InboxDetailHeaderPresenter
              toolbar
              issueKey={target.key}
              {...tools}
              {...leave}
            />
          }
          loading="Loading the issue…"
          onPointerIn={holdPreview}
          onPointerOut={releasePreview}
        />
      </Popover>
    );
  }
  const { issue, description, comments } = details;
  const openUrl = (url: string) => void runCommand('app.openExternal', { url });
  // Keys inside a preview open, as links do; they don't preview again.
  const quietLinkFor = (key: string) => ({
    ...linkFor(key),
    onPreview: undefined,
  });
  const latest = comments.at(-1);
  const myId = me.status === 'connected' ? me.account.id : undefined;
  return (
    <Popover
      testId="issue-preview-popover"
      label={`${issue.key} preview`}
      anchor={{ element: target.element, align: 'start' }}
      onDismiss={closePreview}
      wide
      flush
    >
      <IssuePreviewPresenter
        header={
          <InboxDetailHeaderPresenter
            toolbar
            issueKey={issue.key}
            status={{ kind: statusKind(issue.status), name: issue.status.name }}
            type={issueTypeView(issue.type)}
            {...tools}
            {...leave}
          />
        }
        title={issue.summary}
        chips={
          <IssueLabelsContainer
            issueKey={issue.key}
            issue={issue}
            data={details}
          />
        }
        comments={plural(comments.length, 'comment')}
        latest={
          latest && (
            <ThreadEntryPresenter
              {...commentEntryView(
                {
                  kind: 'comment',
                  comment: latest,
                  mine: !!myId && latest.author?.id === myId,
                },
                now,
                openUrl,
              )}
              linkFor={quietLinkFor}
            />
          )
        }
        description={
          description ? (
            <ProsePresenter
              testId="issue-preview-description"
              blocks={markdownBlocks(description)}
              linkFor={quietLinkFor}
              onOpenUrl={openUrl}
            />
          ) : (
            <Text testId="issue-preview-empty" variant="detailMuted">
              No description
            </Text>
          )
        }
        readingDescription={
          description === null ? 'Reading the description…' : undefined
        }
        onPointerIn={holdPreview}
        onPointerOut={releasePreview}
      />
    </Popover>
  );
}
