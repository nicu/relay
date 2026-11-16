import { runCommand } from '../hooks/useCommands';
import { useSearchCursor } from '../hooks/useSearchCursor';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { SearchPreviewPresenter } from '../presenters/SearchPreviewPresenter';
import { Icon } from '../primitives';
import { issueHitOf, rowIssue, searchPreview } from '../view-models/searchPage';
import { pagePanes, type PagePane } from '../view-models/windowPage';
import { IssueInspectorContainer } from './IssueInspectorContainer';
import { PagePanelContainer } from './PagePanelContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';

/**
 * The Search page's preview (its right panel): the selected result. An
 * issue as My work's panel shows it; a comment, commit, doc or decision as
 * what was found, with the issue it's on beside it (`Result · KEY`).
 */
export function SearchPanelContainer() {
  const { key, row } = useSearchCursor();
  if (!row || row.kind === 'section' || row.kind === 'jira') {
    return (
      <MessagePresenter
        testId="search-preview-none"
        title="Nothing selected"
        detail="Pick a result to see it here."
      />
    );
  }
  // An issue, or a comment or description found in one: the issue, as My
  // work's panel shows it, at what was found, its words marked.
  const found = issueHitOf(row);
  if (row.kind === 'issue' || found) {
    const issueKey = rowIssue(row) ?? '';
    return (
      <SidePanelSwitchContainer
        firstLabel="Issue"
        reset={key}
        details={(sideSwitch) => (
          <IssueInspectorContainer
            issueKey={issueKey}
            sideSwitch={sideSwitch}
            focus={
              found?.comment ? { comment: found.comment, at: 0, n: 0 } : null
            }
            highlight={found?.words}
          />
        )}
      />
    );
  }
  const { open, ...preview } = searchPreview(row);
  const page = {
    label: 'Result',
    lead: <Icon name={row.hit.icon} size="sm" />,
    body: (
      <SearchPreviewPresenter
        {...preview}
        actions={
          open
            ? [
                {
                  label: 'Open',
                  icon: 'external',
                  onClick: () => void runCommand(open.id, open.params as never),
                },
              ]
            : []
        }
      />
    ),
    padded: true,
  };
  const selected = rowIssue(row);
  return (
    <SidePanelSwitchContainer
      panes={pagePanes(page, selected)}
      reset={key}
      details={(sideSwitch, pane) => (
        <PagePanelContainer
          switched={{ sideSwitch, shown: pane as PagePane }}
          page={page}
          selected={selected}
        />
      )}
    />
  );
}
