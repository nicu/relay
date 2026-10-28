import { useEffect, useRef, useState } from 'react';
import type { MoveAsks, MoveFieldValue } from '../../shared/data/models';
import {
  readWorklogForm,
  worklogFormValues,
  type WorklogFormValues,
} from '../../shared/worklog-form';
import type { CommandParams } from '../../shared/commands';
import { useIssueDetails } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import { runCommand } from '../hooks/useCommands';
import {
  MoveIssuePresenter,
  type MoveFieldView,
} from '../presenters/MoveIssuePresenter';
import { SettingsSelectContainer } from './SettingsSelectContainer';

/** A move the dialog makes (`issue.moveWithFields`). */
export type MoveRequest = CommandParams<'issue.moveWithFields'>;

/** What the dialog knows of the move, once Jira's moves are read. */
interface MoveTarget {
  name: string;
  asks: MoveAsks;
}

const NOTHING: MoveAsks = { fields: [], worklog: null };

/**
 * Move to a status through its screen (`issue.moveWithFields`), as Jira
 * described it just before (`issues.moveAsks`): the fields Jira requires,
 * and time: sent with the move when its screen has a Log Work field, else
 * (`logWork` after a refusal) logged as a worklog first. Both go through the
 * outbox, so they work offline and undo.
 */
export function MoveIssueContainer({
  request,
  onClose,
}: {
  request: MoveRequest;
  onClose: () => void;
}) {
  const { key, statusId } = request;
  const details = useIssueDetails(key);
  const transition = useMutation('issueTransition');
  const logWork = useMutation('worklogAdd');
  const [target, setTarget] = useState<MoveTarget | null>(() =>
    request.prepared
      ? { name: request.prepared.to.name, asks: request.prepared.asks }
      : null,
  );
  const [values, setValues] = useState<Record<string, string | string[]>>({});
  const [worklog, setWorklog] = useState<WorklogFormValues>(() =>
    worklogFormValues(),
  );
  const [error, setError] = useState<string | undefined>();
  // The caller's, as it is now (it changes with every render of theirs).
  const close = useRef(onClose);
  close.current = onClose;

  // What the move asks for, read from Jira now when not just read (the
  // refused move's toast).
  const prepared = !!request.prepared;
  useEffect(() => {
    if (prepared) return;
    let current = true;
    void runCommand('issues.moveAsks', { key, statusId }).then((read) => {
      if (!current || !read) return;
      if (!read.to) {
        void runCommand('app.toast', {
          message: `${key}: ${
            read.state === 'gone'
              ? 'Jira’s workflow no longer leads there from where it is'
              : 'Couldn’t ask Jira what this move needs'
          }`,
        });
        close.current();
        return;
      }
      setTarget({ name: read.to.name, asks: read.asks ?? NOTHING });
    });
    return () => {
      current = false;
    };
  }, [key, statusId, prepared]);

  if (!target) return null;
  const { asks } = target;
  // The screen's Log Work field takes time with the move (as Jira's own
  // screen sends it, which is what a validator wanting time checks). Time
  // Jira wanted though the screen has no such field is logged first.
  const withMove = !!asks.worklog;
  const askTime = withMove || !!request.logWork;
  const timeRequired = asks.worklog === 'required' || !!request.logWork;
  const fillable = asks.fields.filter((field) => field.kind !== 'other');
  const unfillable = asks.fields
    .filter((field) => field.kind === 'other')
    .map((field) => field.name);

  const set = (id: string, value: string | string[]) => {
    setError(undefined);
    setValues((now) => ({ ...now, [id]: value }));
  };
  const textOf = (id: string) => {
    const value = values[id];
    return Array.isArray(value) ? value.join(', ') : (value ?? '');
  };

  const submit = () => {
    if (unfillable.length) return;
    const fields: MoveFieldValue[] = [];
    for (const field of fillable) {
      const value = values[field.id] ?? '';
      const empty = Array.isArray(value)
        ? value.length === 0
        : value.trim() === '';
      if (empty) {
        setError(`Jira wants ${field.name} for this move.`);
        return;
      }
      if (field.kind === 'number' && Number.isNaN(Number(value))) {
        setError(`${field.name} is a number.`);
        return;
      }
      fields.push({ id: field.id, kind: field.kind, value });
    }
    let time:
      | { startedAt: number; seconds: number; comment: string }
      | undefined;
    if (askTime && (timeRequired || worklog.duration.trim())) {
      const read = readWorklogForm(worklog);
      if ('error' in read) {
        setError(read.error);
        return;
      }
      time = read;
    }
    onClose();
    const move = () =>
      transition.run({
        key,
        statusId,
        ...(fields.length ? { fields } : {}),
        ...(time && withMove ? { worklog: time } : {}),
      });
    // An issue's changes reach Jira in order: the time, then the move.
    if (time && !withMove) void logWork.run({ key, ...time }).then(move);
    else void move();
  };

  const fieldViews: MoveFieldView[] = fillable.map((field) => {
    if (field.kind === 'option' || field.kind === 'options') {
      const many = field.kind === 'options';
      const picked = values[field.id];
      const ids = Array.isArray(picked) ? picked : picked ? [picked] : [];
      const names = (field.options ?? [])
        .filter((option) => ids.includes(option.id))
        .map((option) => option.name);
      return {
        id: field.id,
        name: field.name,
        pick: (
          <SettingsSelectContainer<string>
            label={field.name}
            options={(field.options ?? []).map((option) => ({
              value: option.id,
              label: option.name,
            }))}
            value={ids[0] ?? ''}
            shown={names.length ? names.join(', ') : `Pick ${field.name}`}
            isChecked={(id) => ids.includes(id)}
            onSelect={(id) =>
              set(
                field.id,
                many
                  ? ids.includes(id)
                    ? ids.filter((was) => was !== id)
                    : [...ids, id]
                  : id,
              )
            }
          />
        ),
      };
    }
    return {
      id: field.id,
      name: field.name,
      input:
        field.kind === 'paragraph' || field.kind === 'comment'
          ? 'paragraph'
          : field.kind === 'date'
            ? 'date'
            : field.kind === 'number'
              ? 'number'
              : 'text',
      value: textOf(field.id),
    };
  });

  return (
    <MoveIssuePresenter
      title={`Move ${key} to ${target.name}`}
      issueTitle={details.data?.issue.summary}
      fields={fieldViews}
      unfillable={unfillable}
      worklog={
        askTime ? { values: worklog, required: timeRequired } : undefined
      }
      error={error}
      onField={set}
      onWorklog={(change) => {
        setError(undefined);
        setWorklog((now) => ({ ...now, ...change }));
      }}
      onSubmit={submit}
      onCancel={onClose}
      onOpenInJira={() => {
        onClose();
        void runCommand('issue.openInBrowser', { key });
      }}
    />
  );
}
