import { useMemo, useState } from 'react';
import type { ConceptPage } from '../../shared/knowledge/api';
import { useIssuesDetails } from '../data/useAssistantContext';
import { runCommand } from '../hooks/useCommands';
import { useIssueRowMenu } from '../hooks/useIssueRowMenu';
import { useNow } from '../hooks/useNow';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { evidenceIssueKeys } from '../view-models/knowledge';
import { toViewItem } from '../view-models/issueRow';
import { IssueListContainer } from './IssueListContainer';

/**
 * A concept's Issues: the issues its evidence comes from, as the shared
 * issue rows every list draws (`issue-row`); ↵ opens one. Issues the app
 * doesn't hold yet are left out until it reads them.
 */
export function ConceptIssuesContainer({ page }: { page: ConceptPage }) {
  const keys = useMemo(() => evidenceIssueKeys(page), [page]);
  const details = useIssuesDetails(keys);
  const now = useNow();
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set());
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const rowMenu = useIssueRowMenu();
  const issues = keys.flatMap((key) => {
    const found = details.get(key);
    return found ? [toViewItem(found.issue, now)] : [];
  });
  if (issues.length === 0) {
    return (
      <MessagePresenter
        testId="concept-issues-empty"
        title={keys.length > 0 ? 'Reading the issues' : 'No issues yet'}
        detail={
          keys.length > 0
            ? `${keys.join(', ')}`
            : 'Issues whose text or fields name this concept show here.'
        }
      />
    );
  }
  return (
    <IssueListContainer
      flat
      groups={[
        {
          id: 'concept-issues',
          title: 'Issues',
          marker: { kind: 'dot', tone: 'info' },
          issues,
        },
      ]}
      selection={selection}
      onSelectionChange={setSelection}
      collapsed={collapsed}
      onCollapsedChange={setCollapsed}
      onActivate={(opened) => {
        if (opened[0]) void runCommand('issue.open', { key: opened[0] });
      }}
      onIssueMenu={rowMenu}
    />
  );
}
