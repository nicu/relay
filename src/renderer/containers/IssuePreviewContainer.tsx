import { useEffect } from 'react';
import { useIssueDetails } from '../data/useIssueDetails';
import { runCommand } from '../hooks/useCommands';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useNow } from '../hooks/useNow';
import { useStore } from '../hooks/useStore';
import {
  closePreview,
  holdPreview,
  releasePreview,
  useIssuePreview,
  type IssuePreviewTarget,
} from '../hooks/useIssuePreview';
import { IssuePreviewPresenter } from '../presenters/IssuePreviewPresenter';
import { MarkdownPresenter } from '../presenters/MarkdownPresenter';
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
 * frosted popover by it (`previewIssue`): its title, its panel's chips
 * (each opens its field's menu, as there), its description and its latest
 * comment. It reads the issue's details, never marks it seen. One per
 * window, mounted beside the menus.
 */
export function IssuePreviewContainer() {
  const target = useIssuePreview();
  // A key pressed or the window left: gone.
  useEffect(() => {
    if (!target) return;
    window.addEventListener('keydown', closePreview);
    window.addEventListener('blur', closePreview);
    return () => {
      window.removeEventListener('keydown', closePreview);
      window.removeEventListener('blur', closePreview);
    };
  }, [target]);
  if (!target) return null;
  return <IssuePreview key={target.key} target={target} />;
}

function IssuePreview({ target }: { target: IssuePreviewTarget }) {
  const details = useIssueDetails(target.key).data;
  const linkFor = useIssueLinks();
  const now = useNow();
  const me = useStore('jira.connection');
  if (!details) return null;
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
    >
      <IssuePreviewPresenter
        issueKey={issue.key}
        keyView={{
          status: statusKind(issue.status),
          type: issueTypeView(issue.type),
        }}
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
            <MarkdownPresenter
              testId="issue-preview-description"
              text={description}
              linkFor={quietLinkFor}
              onOpenUrl={openUrl}
            />
          ) : (
            <Text testId="issue-preview-empty" variant="detailMuted">
              {description === null
                ? 'Reading the description…'
                : 'No description'}
            </Text>
          )
        }
        onPointerIn={holdPreview}
        onPointerOut={releasePreview}
      />
    </Popover>
  );
}
