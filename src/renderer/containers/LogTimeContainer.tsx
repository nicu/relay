import { useState } from 'react';
import { isoDate, parseDuration, formatDuration } from '../../shared/calendar';
import type { Worklog, WorklogDraft } from '../../shared/data/models';
import { isIssueKey } from '../../shared/issue-key';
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

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (date: Date) =>
  `${pad(date.getHours())}:${pad(date.getMinutes())}`;

function initialValues(request: LogTimeRequest): LogTimeValues {
  const { worklog, draft } = request;
  if (draft) {
    const started = new Date(draft.startedAt);
    // A draft's issue can change (one naming none must get one).
    return {
      duration: formatDuration(draft.seconds),
      date: isoDate(started),
      time: clock(started),
      comment: '',
      issue: draft.issueKey,
    };
  }
  if (worklog) {
    const started = new Date(worklog.startedAt);
    return {
      duration: formatDuration(worklog.seconds),
      date: isoDate(started),
      time: clock(started),
      comment: worklog.comment ?? '',
    };
  }
  // Now, to the minute: Jira's own default start.
  const now = new Date();
  return { duration: '', date: isoDate(now), time: clock(now), comment: '' };
}

/** When the typed values say, as epoch ms; NaN if they don't. */
const startedAt = ({ date, time }: LogTimeValues) => {
  const [year, month, day] = date.split('-').map(Number);
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(year, month - 1, day, hours, minutes).getTime();
};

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
    const seconds = parseDuration(values.duration);
    if (!seconds) {
      setError('Type how long, like 1h 30m, 90m or 1:30.');
      return;
    }
    if (seconds > 24 * 3600) {
      setError('One worklog can be 24 hours at most.');
      return;
    }
    const at = startedAt(values);
    if (Number.isNaN(at)) {
      setError('Pick a date and a start time.');
      return;
    }
    if (request.draft && !isIssueKey(key)) {
      setError('Type the issue’s key, like PAY-12.');
      return;
    }
    const fields = { startedAt: at, seconds, comment: values.comment };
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
