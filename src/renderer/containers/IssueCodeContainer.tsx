import { useMemo } from 'react';
import { useKnowledgeIssueCode } from '../data/useKnowledge';
import { runCommand } from '../hooks/useCommands';
import { useStore } from '../hooks/useStore';
import {
  DevRowPresenter,
  IssueCodePresenter,
  RelatedGroupPresenter,
  RelatedRowPresenter,
} from '../presenters/IssueRailPresenter';
import {
  issueCodeHint,
  issueCodeRows,
  type IssueCodeRow,
} from '../view-models/knowledge';
import { RailListContainer } from './RailListContainer';

/**
 * An issue's Code (docs/plans/product-knowledge.md), in the rail: the
 * commits whose message names it (each with its release) and the issues
 * related by code, from git and Jira; nothing while no commit names it. A
 * commit opens on its remote, an issue its page.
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
  const { reasonStyle } = useStore('app.preferences');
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
          getLabel={(row) => {
            switch (row.kind) {
              case 'group':
                return row.title;
              case 'commit':
                return row.view.label;
              case 'related':
                return `${row.view.key} ${row.view.summary}`;
            }
          }}
          label="Code"
          isSelectable={(row) => row.kind !== 'group'}
          renderItem={(row, state) => {
            switch (row.kind) {
              case 'group':
                return (
                  <RelatedGroupPresenter title={row.title} count={row.count} />
                );
              case 'commit':
                return (
                  <DevRowPresenter row={row.view} focused={state.focused} />
                );
              case 'related':
                return (
                  <RelatedRowPresenter
                    item={row.view}
                    focused={state.focused}
                    reasonStyle={reasonStyle}
                  />
                );
            }
          }}
          onOpen={(row) => {
            if (row.kind === 'commit')
              void runCommand('activity.openCommit', {
                repo: row.commit.repo,
                sha: row.commit.sha,
              });
            if (row.kind === 'related')
              void runCommand('issue.open', { key: row.related.issue.key });
          }}
        />
      }
    />
  );
}
