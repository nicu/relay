import { useMemo } from 'react';
import { useKnowledgeIssueCode } from '../data/useKnowledge';
import { runCommand } from '../hooks/useCommands';
import {
  DevRowPresenter,
  IssueCodePresenter,
} from '../presenters/IssueRailPresenter';
import {
  issueCodeHint,
  issueCodeRows,
  type IssueCodeRow,
} from '../view-models/knowledge';
import { RailListContainer } from './RailListContainer';

/**
 * An issue's Code (docs/plans/product-knowledge.md), in the rail: the
 * commits whose message names it, each with its release; nothing while no
 * commit names it. A commit opens on its remote. The issues its code ties
 * to this one are in Connections.
 */
export function IssueCodeContainer({
  issueKey,
  panel,
}: {
  issueKey: string;
  /** Under the description in the issue panel, as Related is there. */
  panel?: boolean;
}) {
  const code = useKnowledgeIssueCode(issueKey);
  const data = code.data;
  const rows = useMemo(() => (data ? issueCodeRows(data) : []), [data]);
  // No commits yet, or none: no section (a local read, so no loader either).
  if (!data || data.commits.length === 0) return null;

  return (
    <IssueCodePresenter
      count={data.commits.length}
      hint={issueCodeHint(data, issueKey)}
      panel={panel}
      list={
        <RailListContainer<IssueCodeRow>
          items={rows}
          getKey={(row) => row.key}
          getLabel={(row) => row.view.label}
          label="Code"
          renderItem={(row, state) => (
            <DevRowPresenter row={row.view} focused={state.focused} />
          )}
          onOpen={(row) =>
            void runCommand('activity.openCommit', {
              repo: row.commit.repo,
              sha: row.commit.sha,
            })
          }
        />
      }
    />
  );
}
