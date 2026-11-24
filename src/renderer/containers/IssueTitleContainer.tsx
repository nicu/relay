import { useState } from 'react';
import { useCommandHandler } from '../hooks/useCommands';
import { useMutation } from '../data/useMutation';
import type { IssuePanel } from '../hooks/useIssuePanel';
import { IssueTitlePresenter } from '../presenters/IssueTitlePresenter';
import { syncMarkView } from '../view-models/syncStatus';

/** An issue's title, edited in place (`issues.rename` or a click). */
export function IssueTitleContainer({
  issueKey,
  panel,
  title,
  page,
}: {
  issueKey: string;
  panel: Pick<IssuePanel, 'data' | 'issue'>;
  /** Inbox titles some items its own way; those aren't the summary. */
  title?: string;
  page?: boolean;
}) {
  const { data, issue } = panel;
  const setField = useMutation('issueSetField');
  const [draft, setDraft] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  useCommandHandler('issues.rename', ({ key }) => {
    if (key === issueKey) setEditing(true);
  });
  const stop = () => {
    setDraft(null);
    setEditing(false);
  };
  return (
    <IssueTitlePresenter
      text={title ?? draft ?? issue?.summary ?? issueKey ?? ''}
      page={page}
      editable={!title && !!data}
      mark={syncMarkView('title', data?.pendingFields.fields.summary)}
      editing={editing}
      onEdit={() => setEditing(true)}
      onChange={setDraft}
      onCommit={() => {
        const next = draft?.trim();
        stop();
        if (next && next !== issue?.summary) {
          void setField.run({ key: issueKey, field: 'summary', value: next });
        }
      }}
      onCancel={stop}
    />
  );
}
