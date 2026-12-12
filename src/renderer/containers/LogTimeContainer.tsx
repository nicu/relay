import { IssueSubjectContainer } from './IssueSubjectContainer';
import { useState } from 'react';
import { isIssueKey } from '../../shared/issue-key';
import {
  initialValues,
  readWorklogForm,
  type LogTimeRequest,
} from '../../shared/worklog-form';
import { useIssueDetails } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import { useAcceptTime } from '../hooks/useAcceptTime';
import { runCommand } from '../hooks/useCommands';
import { LogTimePresenter } from '../presenters/LogTimePresenter';

/**
 * Log Time (`worklogs.log`), Edit Worklog (`worklogs.edit`), Edit Draft
 * (`timesheet.editDraft`, which accepts it as changed) and a timer's entry
 * (edited, or time added with `timers.addTime`): one dialog; a worklog goes
 * to Jira through the outbox, so it works offline and undoes; a timer's
 * time stays the timer's, real time.
 */
export function LogTimeContainer({
  request,
  onClose,
}: {
  request: LogTimeRequest;
  onClose: () => void;
}) {
  const [values, setValues] = useState(() => initialValues(request));
  const [initialDuration] = useState(values.duration);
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
  const acceptTime = useAcceptTime();
  const [error, setError] = useState<string | undefined>();

  // A timer's entry (docs/plans/playbooks.md › Timers): the issue's time
  // for the day, real time, saved back to the timer, never to Jira.
  const timed = request.draft?.timer ? request.draft : undefined;
  const addingTime = !!request.key && !!request.timer;
  const saveTimer = (fields: { startedAt: number; seconds: number }) => {
    if (timed) {
      // A running one keeps running; the time it holds changes only when
      // its duration was changed here.
      void runCommand('timers.adjust', {
        id: timed.id,
        startedAt: fields.startedAt,
        ...(values.duration !== initialDuration
          ? { seconds: fields.seconds }
          : {}),
      });
    } else {
      void runCommand('timers.add', {
        key,
        startedAt: fields.startedAt,
        seconds: fields.seconds,
      });
    }
  };

  const submit = () => {
    const fields = readWorklogForm(values);
    if ('error' in fields) {
      setError(fields.error);
      return;
    }
    if (timed || addingTime) {
      onClose();
      saveTimer(fields);
      return;
    }
    if (request.draft && !isIssueKey(key)) {
      setError('Type the issue’s key, like PAY-12.');
      return;
    }
    onClose();
    if (request.draft)
      void acceptTime({ ids: [request.draft.id], change: { key, ...fields } });
    else if (request.worklog)
      void edit.run({ id: request.worklog.id, ...fields });
    else void add.run({ key, ...fields });
  };

  const { draft, worklog } = request;
  let title = 'Log time';
  let submitLabel = 'Log time';
  let onDelete: (() => void) | undefined;
  if (timed) {
    title = 'Edit timer';
    submitLabel = 'Save';
    onDelete = () => {
      onClose();
      void runCommand('worklogs.delete', { ids: [timed.id] });
    };
  } else if (addingTime) {
    title = 'Add timer time';
    submitLabel = 'Add';
  } else if (draft) {
    title = 'Accept draft';
    submitLabel = 'Accept';
    onDelete = () => {
      onClose();
      void runCommand('worklogs.delete', { ids: [draft.id] });
    };
  } else if (worklog) {
    title = 'Edit worklog';
    submitLabel = 'Save';
    onDelete = () => {
      onClose();
      void runCommand('worklogs.delete', { ids: [worklog.id] });
    };
  }

  return (
    <LogTimePresenter
      title={title}
      subject={
        isIssueKey(key) ? <IssueSubjectContainer issueKey={key} /> : undefined
      }
      issueTitle={
        (ownIssue ? details.data?.issue.summary : undefined) ??
        request.worklog?.issueSummary ??
        (timed ? timed.issueSummary : request.draft?.reason)
      }
      values={values}
      error={error}
      submitLabel={submitLabel}
      onChange={(change) => {
        setError(undefined);
        setValues((current) => ({ ...current, ...change }));
      }}
      onSubmit={submit}
      deleteLabel={request.draft && !timed ? 'Discard' : 'Delete'}
      onDelete={onDelete}
      onCancel={onClose}
    />
  );
}
