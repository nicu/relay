import { useLayoutEffect, useState } from 'react';
import { formatAge } from '../../shared/format';
import { useIssueDetails } from '../data/useIssueDetails';
import { runCommand } from '../hooks/useCommands';
import type { IssueLinkTarget } from '../hooks/useIssueLinks';
import { useNow } from '../hooks/useNow';
import { useTokenPx } from '../hooks/useTokenPx';
import { IssueCommentPresenter } from '../presenters/IssueCommentPresenter';
import { IssueDetailsPresenter } from '../presenters/IssueDetailsPresenter';

/** A comment counts as edited when it changed a minute or more after posting. */
const EDITED_AFTER = 60_000;

const openUrl = (url: string) => void runCommand('app.openExternal', { url });

/**
 * An issue's description and comment thread, read from the `issue:KEY` topic
 * (fetched from Jira on first read). Renders nothing for an unknown issue.
 */
export function IssueDetailsContainer({
  issueKey,
  linkFor,
}: {
  issueKey: string;
  linkFor: (key: string) => IssueLinkTarget;
}) {
  const details = useIssueDetails(issueKey);
  const now = useNow();
  const [expanded, setExpanded] = useState(false);
  const clampHeight = useTokenPx('--prose-clamp-h');
  // The description's full height, followed as it appears and reflows.
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  const [contentHeight, setContentHeight] = useState(0);
  useLayoutEffect(() => {
    if (!content) return;
    const measure = () => setContentHeight(content.clientHeight);
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    measure();
    return () => observer.disconnect();
  }, [content]);

  const data = details.data;
  if (details.status === 'ready' && !data) return null;

  const fetched = data?.detailsSyncedAt != null;
  const waiting = details.status === 'loading' || details.refreshing;
  const state = fetched ? 'ready' : waiting ? 'loading' : 'unavailable';

  return (
    <IssueDetailsPresenter
      description={{
        state,
        message: details.error
          ? `Couldn’t load it from Jira: ${details.error}`
          : 'Loads from Jira once it’s reachable.',
        text: data?.description ?? '',
        collapsed: !expanded,
        // Measured unclamped; a pixel of slack keeps rounding from showing it.
        collapsible: contentHeight > clampHeight + 1,
        onToggle: () => setExpanded((open) => !open),
        contentRef: setContent,
      }}
      comments={
        fetched && data
          ? data.comments.map((comment) => (
              <IssueCommentPresenter
                key={comment.id}
                author={comment.author?.name ?? 'Someone'}
                avatarUrl={comment.author?.avatarUrl}
                time={formatAge(comment.createdAt, now)}
                edited={comment.updatedAt - comment.createdAt >= EDITED_AFTER}
                body={comment.body}
                linkFor={linkFor}
                onOpenUrl={openUrl}
              />
            ))
          : null
      }
      linkFor={linkFor}
      onOpenUrl={openUrl}
    />
  );
}
