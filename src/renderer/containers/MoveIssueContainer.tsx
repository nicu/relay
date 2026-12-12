import { moveOptionLead } from '../view-models/menuLeads';
import { IssueSubjectContainer } from './IssueSubjectContainer';
import { useEffect, useRef, useState } from 'react';
import type { MoveAsks, MoveFieldValue } from '../../shared/data/models';
import {
  readWorklogForm,
  worklogFormValues,
  type WorklogFormValues,
} from '../../shared/worklog-form';
import { useIssueDetails } from '../data/useIssueDetails';
import { runCommand } from '../hooks/useCommands';
import { MoveIssuePresenter } from '../presenters/MoveIssuePresenter';
import type { MoveFieldView } from '../view-models/moveIssue';
import { moveFieldInput } from '../view-models/moveField';
import { SettingsSelectContainer } from './SettingsSelectContainer';
import type { MoveRequest } from '../view-models/dialogRequests';

/** What the dialog knows of the move, once Jira's moves are read. */
interface MoveTarget {
  name: string;
  asks: MoveAsks;
}

const NOTHING: MoveAsks = { fields: [], worklog: null };

/**
 * Move to a status through its screen (`issues.moveWithFields`), as Jira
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
          message:
            read.state === 'gone'
              ? `Couldn’t move ${key}: Jira’s workflow no longer leads there from where it is.`
              : `Couldn’t ask Jira what moving ${key} needs.`,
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
    void runCommand('issues.move', {
      key,
      statusId,
      fields,
      ...(time && withMove ? { worklog: time } : {}),
      ...(time && !withMove ? { logFirst: time } : {}),
      checked: true,
      approves: request.approves,
    }).then((moved) => {
      // Made: what was waiting on it goes on (a plugin's walk).
      const then = request.then?.call;
      if (moved?.state === 'moved' && then)
        void runCommand(then.id, then.params);
    });
  };

  const fieldViews: MoveFieldView[] = fillable.map((field) => {
    if (field.kind === 'option' || field.kind === 'options') {
      const many = field.kind === 'options';
      const picked = values[field.id];
      const ids = Array.isArray(picked) ? picked : picked ? [picked] : [];
      const toggled = (id: string) =>
        ids.includes(id) ? ids.filter((was) => was !== id) : [...ids, id];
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
              lead: moveOptionLead(field.id, option.name),
            }))}
            value={ids[0] ?? ''}
            shown={names.length ? names.join(', ') : `Pick ${field.name}`}
            isChecked={(id) => ids.includes(id)}
            several={many}
            onSelect={(id) => set(field.id, many ? toggled(id) : id)}
          />
        ),
      };
    }
    return {
      id: field.id,
      name: field.name,
      input: moveFieldInput(field.kind),
      value: textOf(field.id),
    };
  });

  return (
    <MoveIssuePresenter
      title={`Move to ${target.name}`}
      subject={<IssueSubjectContainer issueKey={key} />}
      issueTitle={details.data?.issue.summary}
      refusal={request.refusal}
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
        void runCommand('issues.openInBrowser', { key });
      }}
    />
  );
}
