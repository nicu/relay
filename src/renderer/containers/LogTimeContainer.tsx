import { useState } from 'react';
import type { Worklog, WorklogDraft } from '../../shared/data/models';
import { isIssueKey } from '../../shared/issue-key';
import { readWorklogForm, worklogFormValues } from '../../shared/worklog-form';
import { useIssueDetails } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import {
  LogTimePresenter,
  type LogTimeValues,
} from '../presenters/LogTimePresenter';

/** What the dialog is for: new time on an issue, one worklog, or a draft to accept. */
export type LogTimeRequest =
  | { key: string; worklog?: undefined; draft?: undefined }
  | { key?: undefined; worklog: Worklog; draft?: undefined }
  | { key?: undefined; worklog?: undefined; draft: WorklogDraft };

function initialValues(request: LogTimeRequest): LogTimeValues {
  const { worklog, draft } = request;
  // A draft's issue can change (one naming none must get one).
  if (draft)
    return {
      ...worklogFormValues(new Date(draft.startedAt), draft.seconds),
      issue: draft.issueKey,
    };
  if (worklog)
    return worklogFormValues(
      new Date(worklog.startedAt),
      worklog.seconds,
      worklog.comment ?? '',
    );
  // Now, to the minute: Jira's own default start.
  return worklogFormValues();
}

/**
 * Log Time (`worklog.log`), Edit Worklog (`worklog.edit`) and Edit Draft
 * (`timesheet.editDraft`, which accepts it as changed): one dialog; saving
 * goes to Jira through the outbox, so it works offline and undoes.
 */
export function LogTimeContainer({
  request,
  onClose,
}: {
  request: LogTimeRequest;
  onClose: () => void;
}) {
  const [values, setValues] = useState(() => initialValues(request));
  const key =
    values.issue?.trim().toUpperCase() ??
    request.worklog?.issueKey ??
    request.key ??
    '';
  // A draft's own issue only: a key being typed isn't looked up per keystroke.
  const details = useIssueDetails(request.draft ? request.draft.issueKey : key);
  const ownIssue = !request.draft || key === request.draft.issueKey;
  const add = useMutation('worklogAdd');
  const edit = useMutation('worklogEdit');
  const remove = useMutation('worklogDelete');
  const accept = useMutation('worklogDraftsAccept');
  const discard = useMutation('worklogDraftsDiscard');
  const [error, setError] = useState<string | undefined>();

  const submit = () => {
    const fields = readWorklogForm(values);
    if ('error' in fields) {
      setError(fields.error);
      return;
    }
    if (request.draft && !isIssueKey(key)) {
      setError('Type the issue’s key, like PAY-12.');
      return;
    }
    onClose();
    if (request.draft)
      void accept.run({ ids: [request.draft.id], change: { key, ...fields } });
    else if (request.worklog)
      void edit.run({ id: request.worklog.id, ...fields });
    else void add.run({ key, ...fields });
  };
  const title = request.draft
    ? `Accept draft${isIssueKey(key) ? ` on ${key}` : ''}`
    : request.worklog
      ? `Edit worklog on ${key}`
      : `Log time on ${key}`;

  return (
    <LogTimePresenter
      title={title}
      issueTitle={
        (ownIssue ? details.data?.issue.summary : undefined) ??
        request.worklog?.issueSummary ??
        request.draft?.reason
      }
      values={values}
      error={error}
      submitLabel={
        request.draft ? 'Accept' : request.worklog ? 'Save' : 'Log time'
      }
      onChange={(change) => {
        setError(undefined);
        setValues((current) => ({ ...current, ...change }));
      }}
      onSubmit={submit}
      deleteLabel={request.draft ? 'Discard' : 'Delete'}
      onDelete={
        request.draft
          ? () => {
              onClose();
              void discard.run({ ids: [request.draft.id] });
            }
          : request.worklog
            ? () => {
                onClose();
                void remove.run({ id: request.worklog.id });
              }
            : undefined
      }
      onCancel={onClose}
    />
  );
}
