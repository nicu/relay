import { runCommand } from '../hooks/useCommands';
import { useSearchCursor } from '../hooks/useSearchCursor';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { SearchPreviewPresenter } from '../presenters/SearchPreviewPresenter';
import { Icon } from '../primitives';
import {
  issueHitOf,
  previewable,
  rowIssue,
  searchPreview,
} from '../view-models/searchPage';
import { IssueInspectorContainer } from './IssueInspectorContainer';
import { PagePanelContainer } from './PagePanelContainer';

/**
 * The Search page's peek (its right side): the selected result. An issue
 * as every issue panel shows it, a comment or description as its issue; a
 * decision as what was found, with Open on its toolbar.
 */
export function SearchPanelContainer() {
  const { row } = useSearchCursor();
  if (!previewable(row)) {
    return <EmptyPanelPresenter kind="result" />;
  }
  // An issue, or a comment or description found in one: the issue, as My
  // work's panel shows it, at what was found, its words marked.
  const found = issueHitOf(row);
  if (row.kind === 'issue' || found) {
    const issueKey = rowIssue(row) ?? '';
    return (
      <IssueInspectorContainer
        issueKey={issueKey}
        focus={found?.comment ? { comment: found.comment, at: 0, n: 0 } : null}
        highlight={found?.words}
      />
    );
  }
  const { open, ...preview } = searchPreview(row);
  const page = {
    label: 'Result',
    lead: <Icon name={row.hit.icon} size="sm" />,
    body: <SearchPreviewPresenter {...preview} />,
    padded: true,
    // Where to open it: the toolbar's, as every panel's tools.
    tools: open
      ? [
          {
            label: 'Open',
            icon: 'external' as const,
            onClick: () => void runCommand(open.id, open.params as never),
          },
        ]
      : [],
  };
  return <PagePanelContainer page={page} />;
}
