// A worklog as its form holds it (Log time, the move dialog's Log work):
// what's typed, its defaults, and reading it back as a worklog.

import { isoDate, parseDuration } from './calendar';
import type { Worklog, WorklogDraft } from './data/models';
import { formatDuration } from './format';

export interface WorklogFormValues {
  /** As typed: `1h 30m`, `90m`, `1:30`. */
  duration: string;
  /** `YYYY-MM-DD`. */
  date: string;
  /** `HH:MM`. */
  time: string;
  comment: string;
  /** A draft's issue key, as typed; undefined where the issue is fixed. */
  issue?: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (date: Date) =>
  `${pad(date.getHours())}:${pad(date.getMinutes())}`;

/** A worklog's form, from when it started and how long (now, empty: new time). */
export function worklogFormValues(
  started = new Date(),
  seconds?: number,
  comment = '',
): WorklogFormValues {
  return {
    duration: seconds ? formatDuration(seconds) : '',
    date: isoDate(started),
    time: clock(started),
    comment,
  };
}

/** What the dialog is for: new time on an issue, one worklog, or a draft to accept. */
/**
 * What the Log time dialog opens for: logging on an issue, a worklog, a
 * draft to accept, or a timer's stretch (`draft.timer`: its real start and
 * length, saved back to the timer). `timer` with a key: a stretch to add.
 */
export type LogTimeRequest =
  | { key: string; worklog?: undefined; draft?: undefined; timer?: boolean }
  | { key?: undefined; worklog: Worklog; draft?: undefined; timer?: undefined }
  | {
      key?: undefined;
      worklog?: undefined;
      draft: WorklogDraft;
      timer?: undefined;
    };

/** The dialog's form as it opens for a request. */
export function initialValues(request: LogTimeRequest): WorklogFormValues {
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

/** When the typed values say, as epoch ms; NaN if they don't. */
const startedAt = ({ date, time }: WorklogFormValues) => {
  const [year, month, day] = date.split('-').map(Number);
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(year, month - 1, day, hours, minutes).getTime();
};

/** The form as a worklog, or why it can't be one as typed. */
export function readWorklogForm(
  values: WorklogFormValues,
): { startedAt: number; seconds: number; comment: string } | { error: string } {
  const seconds = parseDuration(values.duration);
  if (!seconds) return { error: 'Type how long, like 1h 30m, 90m or 1:30.' };
  if (seconds > 24 * 3600)
    return { error: 'One worklog can be 24 hours at most.' };
  const at = startedAt(values);
  if (Number.isNaN(at)) return { error: 'Pick a date and a start time.' };
  return { startedAt: at, seconds, comment: values.comment };
}
