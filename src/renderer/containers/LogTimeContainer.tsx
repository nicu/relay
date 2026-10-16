import { useState } from 'react';
import { isoDate, parseDuration, formatDuration } from '../../shared/calendar';
import type { Worklog } from '../../shared/data/models';
import { useIssueDetails } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import {
  LogTimePresenter,
  type LogTimeValues,
} from '../presenters/LogTimePresenter';

/** What the dialog is for: new time on an issue, or one worklog. */
export type LogTimeRequest =
  | { key: string; worklog?: undefined }
  | { key?: undefined; worklog: Worklog };

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (date: Date) =>
  `${pad(date.getHours())}:${pad(date.getMinutes())}`;

function initialValues(request: LogTimeRequest): LogTimeValues {
  const { worklog } = request;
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
 * Log Time (`worklog.log`) and Edit Worklog (`worklog.edit`): one dialog;
 * saving goes to Jira through the outbox, so it works offline and undoes.
 */
export function LogTimeContainer({
  request,
  onClose,
}: {
  request: LogTimeRequest;
  onClose: () => void;
}) {
  const key = request.worklog?.issueKey ?? request.key ?? '';
  const details = useIssueDetails(key);
  const add = useMutation('worklogAdd');
  const edit = useMutation('worklogEdit');
  const remove = useMutation('worklogDelete');
  const [values, setValues] = useState(() => initialValues(request));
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
    const fields = { startedAt: at, seconds, comment: values.comment };
    onClose();
    if (request.worklog) void edit.run({ id: request.worklog.id, ...fields });
    else void add.run({ key, ...fields });
  };

  return (
    <LogTimePresenter
      title={request.worklog ? `Edit worklog on ${key}` : `Log time on ${key}`}
      issueTitle={details.data?.issue.summary ?? request.worklog?.issueSummary}
      values={values}
      error={error}
      submitLabel={request.worklog ? 'Save' : 'Log time'}
      onChange={(change) => {
        setError(undefined);
        setValues((current) => ({ ...current, ...change }));
      }}
      onSubmit={submit}
      onDelete={
        request.worklog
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
