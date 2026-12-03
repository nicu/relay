import { useStore } from '../hooks/useStore';
import type { ComponentType } from 'react';
import { shownKey } from '../../shared/new-issue';
import { pageLayout, pageTitle, type PageView } from '../../shared/pages';
import { usePeek, usePeekFocus } from '../hooks/usePeek';
import { PeekCrumbPresenter } from '../presenters/PeekCrumbPresenter';
import { peekCrumbName } from '../view-models/windowPage';
import { IssueInspectorContainer } from './IssueInspectorContainer';
import { StandupPeekReasonContainer } from './StandupPeekReasonContainer';
import { TimesheetPeekReasonContainer } from './TimesheetPeekReasonContainer';

/** Over the peeked issue's description, by page: why it's on the list. */
const PEEK_REASONS: Partial<
  Record<string, ComponentType<{ issueKey: string }>>
> = {
  standup: StandupPeekReasonContainer,
  timesheet: TimesheetPeekReasonContainer,
};

/**
 * The peek (docs/ui-structure.md › Page layouts): the issue under the
 * page's list cursor, as every issue panel shows it. Over a page's rail it
 * leads with the way back, `‹ Release 4.2 › KEY`; at a signal it was
 * opened at (`usePeekEvents`), it opens there.
 */
export function IssuePeekContainer({
  page,
  issueKey,
}: {
  page: PageView;
  issueKey: string | null;
}) {
  const [, setPeeking] = usePeek(page.id);
  // A project's page is named as its tab is: the project's name.
  const projects = useStore('jira.projectList');
  const focus = usePeekFocus(issueKey);
  const Reason = PEEK_REASONS[page.id];
  const crumb = pageLayout(page) === 'page' && issueKey && (
    <PeekCrumbPresenter
      page={peekCrumbName(
        pageTitle(page.id, {
          project: page.projectKey
            ? projects?.find((one) => one.key === page.projectKey)?.name
            : undefined,
        }),
      )}
      issueLabel={shownKey(issueKey)}
      onBack={() => setPeeking(false)}
    />
  );
  return (
    <IssueInspectorContainer
      issueKey={issueKey}
      crumb={crumb || undefined}
      reason={Reason && issueKey && <Reason issueKey={issueKey} />}
      focus={focus}
    />
  );
}
