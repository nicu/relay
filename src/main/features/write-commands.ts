import { sameRelease } from '../../shared/release-readiness';
import type { AppContext } from '../core/context';
import type { CommandContext } from '../core/commands';
import { FIELD_NAMES } from '../data/issue-writes/fields';
import type { Write, WriteAlso, WriteCall } from '../data/mutations';
import { runQuery, type Queries } from '../data/queries';
import type { RulesRepository } from '../db/rules';
import type { Outbox } from '../sync/outbox';
import {
  batchAlongNote,
  batchName,
  editedList,
  planBatchMove,
  type BatchMoveOutcome,
  type BatchOutcome,
} from '../../shared/batch';
import type { CommandParams } from '../../shared/commands';
import type { OutboxKind } from '../../shared/data/outbox';
import type {
  DraftPublishOutcome,
  MoveOutcome,
} from '../../shared/data/models';
import { addDays } from '../../shared/calendar';
import { anyUnread } from '../../shared/inbox-items';
import { otherSide } from '../../shared/issue-relations';
import { defaultMentionLink } from '../../shared/mentions';
import { moveMissing, namedMoveFields } from '../../shared/move';
import { ruleAction as ruleActionOf } from '../../shared/actions/from';
import { createActionResolver } from '../actions/resolve';
import { captureAttachCalls } from '../browser/capture-hub';
import type { Action } from '../../shared/rules/model';
import { isDraftIssueKey } from '../../shared/new-issue';
import { isRichFieldId } from '../../shared/rich-fields';
import { isDraftId } from '../../shared/timesheet';
import { isTimerId } from '../../shared/timers';
import { errorMessage } from '../../shared/errors';

/**
 * Commands that change data and need no window: each runs the same from a
 * click, a shortcut, a menu, MCP or anything else in main. What comes from a
 * window is the user's own action, an undo step; a caller with no window
 * (automation) isn't recorded. Choosing or asking (a status menu, a move's
 * dialog) stays the window's: it reads the outcome these return.
 */
/** How long a move sent now waits for Jira before it answers `queued`. */
const MOVE_NOW_WAIT = 120_000;

export function registerWriteCommands(
  context: AppContext,
  write: Write,
  queries: Queries,
  rules: Pick<RulesRepository, 'ask' | 'resolveAsk' | 'reopenAsk'>,
  outbox: Pick<
    Outbox,
    | 'discard'
    | 'draftsToPublish'
    | 'newIssueAt'
    | 'whenPublished'
    | 'whenPushed'
  >,
) {
  const { commands, stores, captures } = context;
  const actions = createActionResolver({ queries, commands });

  // A rule's ask, resolved by the change it asked for and back with its undo.
  const approving = (id: string | undefined): WriteAlso | undefined =>
    id
      ? {
          apply: () => rules.resolveAsk(id, Date.now()),
          revert: () => rules.reopenAsk(id),
        }
      : undefined;

  commands.handle('inbox.markAllRead', (_params, origin) =>
    write('inboxMarkAll', { read: true }, { record: !!origin.window }),
  );
  commands.handle('inbox.markAllUnread', (_params, origin) =>
    write('inboxMarkAll', { read: false }, { record: !!origin.window }),
  );
  commands.handle('inbox.clearRead', (_params, origin) =>
    write('inboxClearAll', { onlyRead: true }, { record: !!origin.window }),
  );
  commands.handle('inbox.clearAll', (_params, origin) =>
    write('inboxClearAll', {}, { record: !!origin.window }),
  );

  // The Errors page's deletes (docs/data-layer.md › Error log).
  commands.handle('errors.clear', (_params, origin) =>
    write('errorsClear', {}, { record: !!origin.window }),
  );
  commands.handle('errors.delete', ({ ids }, origin) =>
    write('errorDelete', { ids }, { record: !!origin.window }),
  );
  // Inbox's triage on explicit items: the window's Done, Not mine and
  // Snooze resolve the selection, then run these.
  commands.handle('inbox.done', ({ ids }, origin) =>
    write('inboxClear', { ids, how: 'done' }, { record: !!origin.window }),
  );
  commands.handle('inbox.dismiss', ({ ids }, origin) =>
    write('inboxClear', { ids, how: 'dismissed' }, { record: !!origin.window }),
  );
  commands.handle('inbox.snooze', ({ ids, until, condition }, origin) =>
    write(
      'inboxSnooze',
      { ids, until, condition },
      { record: !!origin.window },
    ),
  );
  commands.handle('inbox.wake', ({ ids }, origin) =>
    write('inboxWake', { ids }, { record: !!origin.window }),
  );
  // Read if any of them is unread, else all back to unread.
  commands.handle('inbox.toggleRead', ({ ids }, origin) => {
    const { items } = runQuery(queries, 'inbox', {}).data;
    const record = !!origin.window;
    if (anyUnread(items, ids)) write('inboxMarkRead', { ids }, { record });
    else write('inboxMarkUnread', { ids }, { record });
  });

  // An item read up to one of its changes: unread from there on.
  commands.handle('inbox.markUnreadFrom', ({ id, from }, origin) => {
    write('inboxMarkUnread', { ids: [id], from }, { record: !!origin.window });
  });

  // A calendar entry is time logged, a draft of it, or a timer's entry
  // (docs/plans/playbooks.md › Timers): each goes its own way.
  commands.handle('worklogs.delete', ({ ids }, origin) => {
    const record = !!origin.window;
    const drafts = ids.filter(isDraftId);
    if (drafts.length > 0) {
      write('worklogDraftsDiscard', { ids: drafts }, { record });
    }
    const timed = ids.filter(isTimerId);
    if (timed.length > 0) write('timerDiscard', { ids: timed }, { record });
    for (const id of ids) {
      if (!isDraftId(id) && !isTimerId(id)) {
        write('worklogDelete', { id }, { record });
      }
    }
  });

  // Timesheet drafts by id (the window's `…Selected` resolve its selection).
  commands.handle('timesheet.discardDrafts', ({ ids }, origin) =>
    write('worklogDraftsDiscard', { ids }, { record: !!origin.window }),
  );
  commands.handle('timesheet.pinDrafts', ({ ids }, origin) =>
    write(
      'worklogDraftsPin',
      { ids, pinned: true },
      { record: !!origin.window },
    ),
  );
  commands.handle('timesheet.unpinDrafts', ({ ids }, origin) =>
    write(
      'worklogDraftsPin',
      { ids, pinned: false },
      { record: !!origin.window },
    ),
  );

  // A drag on the Timesheet: a draft or a timer's entry changes locally, a
  // worklog through the outbox.
  commands.handle('worklogs.move', ({ id, startedAt }, origin) => {
    const record = !!origin.window;
    if (isTimerId(id)) {
      write('timerAdjust', { id, startedAt }, { record });
      return;
    }
    write(
      isDraftId(id) ? 'worklogDraftsMove' : 'worklogMove',
      { id, startedAt },
      { record },
    );
  });
  commands.handle('worklogs.resize', ({ id, seconds }, origin) => {
    const record = !!origin.window;
    if (isTimerId(id)) {
      write('timerAdjust', { id, seconds }, { record });
      return;
    }
    write(
      isDraftId(id) ? 'worklogDraftsMove' : 'worklogMove',
      { id, seconds },
      { record },
    );
  });

  // A new issue goes as a draft does, its comments with it, and undo brings
  // them all back. Any other change has its own way back: its base.
  commands.handle('outbox.discard', ({ id }, origin) => {
    const key = outbox.newIssueAt(id);
    if (key) {
      write('issueDraftDiscard', { keys: [key] }, { record: !!origin.window });
    } else outbox.discard(id);
  });

  // One issue written: the same outcome a batch returns.
  const wrote = (key: string): BatchOutcome => ({
    changed: [key],
    unchanged: [],
    refused: [],
  });
  const unchanged = (key: string): BatchOutcome => ({
    changed: [],
    unchanged: [key],
    refused: [],
  });

  commands.handle('issues.assignToMe', ({ key }, origin) => {
    const connection = stores.get('jira.connection');
    if (connection?.status !== 'connected') {
      throw new Error('Connect to Jira to take an issue.');
    }
    write(
      'issueAssign',
      { key, accountId: connection.account.id },
      { record: !!origin.window },
    );
    return wrote(key);
  });
  // A capture's files on an issue, through the outbox as any attachment,
  // each an undo step from a window.
  commands.handle('captures.attach', ({ id, key }, origin) => {
    const calls = captureAttachCalls(captures.store, id, key);
    for (const call of calls)
      write(call.mutation, call.params, { record: !!origin.window });
    return { key, attached: calls.map((call) => call.params.name) };
  });
  commands.handle('issues.unassign', ({ key }, origin) => {
    write('issueAssign', { key, accountId: null }, { record: !!origin.window });
    return wrote(key);
  });

  commands.handle('issues.removeRelation', (params, origin) => {
    write('issueRelationRemove', params, { record: !!origin.window });
    return wrote(params.key);
  });
  // Backlinks: a mentioning issue linked to the one it names (Relates to
  // unless asked), kept with a draft when the mentioning one is a draft.
  commands.handle(
    'issues.linkMention',
    ({ key, otherKey, type, side }, origin) => {
      const types = runQuery(queries, 'issueFields', { key }).data?.linkTypes;
      const fallback = defaultMentionLink(types ?? []);
      const how = {
        type: type ?? fallback.type.name,
        side: side ?? fallback.side,
      };
      const params = isDraftIssueKey(otherKey)
        ? { key: otherKey, otherKey: key, ...how, side: otherSide(how.side) }
        : { key, otherKey, ...how };
      write('issueRelationAdd', params, { record: !!origin.window });
      return wrote(key);
    },
  );
  commands.handle('issues.deleteAttachment', (params, origin) => {
    write('issueAttachmentRemove', params, { record: !!origin.window });
    return wrote(params.key);
  });
  commands.handle('issues.removeWebLink', ({ key, id }, origin) => {
    write('issueLinkRemove', { key, id }, { record: !!origin.window });
    return wrote(key);
  });
  commands.handle('comments.delete', ({ key, id }, origin) => {
    write('issueCommentDelete', { key, id }, { record: !!origin.window });
    return wrote(key);
  });

  // Waits for Jira's answer: the window opens what it came to, or stays on
  // the draft (outbox.whenPublished).
  commands.handle(
    'issues.publishDraft',
    async ({ key }, origin): Promise<DraftPublishOutcome> => {
      if (!isDraftIssueKey(key)) {
        return { state: 'failed', key, error: `${key} isn’t a draft.` };
      }
      try {
        write(
          'issueDraftPublish',
          { keys: [key] },
          { record: !!origin.window },
        );
      } catch (error) {
        return {
          state: 'failed',
          key,
          error: errorMessage(error),
        };
      }
      // Its draft epic went with it: watched too, so a refused one is a
      // draft again.
      const epics = outbox.draftsToPublish([key]).filter((k) => k !== key);
      const [outcome] = await Promise.all([
        outbox.whenPublished(key),
        ...epics.map((epic) => outbox.whenPublished(epic)),
      ]);
      return outcome;
    },
  );
  commands.handle('issues.discardDraft', ({ key }, origin) => {
    if (!isDraftIssueKey(key)) return unchanged(key);
    write('issueDraftDiscard', { keys: [key] }, { record: !!origin.window });
    return wrote(key);
  });
  commands.handle('issues.publishDrafts', async ({ keys }, origin) => {
    // With the draft epics they go in, epics first.
    const drafts = outbox.draftsToPublish([...new Set(keys)]);
    if (drafts.length === 0) return [];
    try {
      write('issueDraftPublish', { keys: drafts }, { record: !!origin.window });
    } catch (error) {
      const message = errorMessage(error);
      return drafts.map((key) => ({
        state: 'failed' as const,
        key,
        error: message,
      }));
    }
    return Promise.all(drafts.map((key) => outbox.whenPublished(key)));
  });
  commands.handle('issues.discardDrafts', ({ keys }, origin) => {
    const drafts = [...new Set(keys)].filter(isDraftIssueKey);
    if (drafts.length > 0) {
      write('issueDraftDiscard', { keys: drafts }, { record: !!origin.window });
    }
  });

  // A change to a selection: each issue's own write (or why it can't be
  // made, or that it's that way already), all of them one undo step, and
  // what each came to once Jira answers or they're on their way.
  const batch = async (
    planned: readonly Planned[],
    pushed: { kind: OutboxKind; target?: string },
    step: (keys: string[]) => { label: string; done: string },
    origin: CommandContext,
  ): Promise<BatchOutcome> => {
    const outcome: BatchOutcome = { changed: [], unchanged: [], refused: [] };
    const writing = planned.flatMap(({ key, call }) =>
      typeof call === 'object' && 'mutation' in call ? [{ key, call }] : [],
    );
    const results = write.all(
      writing.map(({ call }) => call),
      {
        record: !!origin.window,
        step: () => step(writing.map(({ key }) => key)),
      },
    );
    const written = new Map(writing.map(({ key }, i) => [key, results[i]]));
    const sent: string[] = [];
    for (const { key, call } of planned) {
      const result = written.get(key) ?? call;
      if (result === 'unchanged') outcome.unchanged.push(key);
      else if (result === 'written') sent.push(key);
      else if ('error' in result) {
        outcome.refused.push({ key, error: result.error });
      }
    }
    const answers = await outbox.whenPushed(
      sent.map((key) => ({ key, ...pushed })),
    );
    for (const answer of answers) {
      if (answer.state === 'failed') {
        outcome.refused.push({ key: answer.key, error: answer.error });
      } else outcome.changed.push(answer.key);
    }
    return outcome;
  };

  commands.handle(
    'issues.assignMany',
    ({ keys, accountId, person }, origin) => {
      const connection = stores.get('jira.connection');
      const me = connection?.status === 'connected' ? connection.account : null;
      const name =
        accountId === null
          ? null
          : (person?.name ?? (accountId === me?.id ? me.name : accountId));
      return batch(
        distinct(keys).map((key) => ({
          key,
          call: {
            mutation: 'issueAssign',
            params: { key, accountId, ...(person ? { person } : {}) },
          },
        })),
        { kind: 'assign' },
        (sent) => {
          const what = batchName(sent);
          return name
            ? {
                label: `Assign ${what} to ${name}`,
                done: `Assigned ${what} to ${name}`,
              }
            : { label: `Unassign ${what}`, done: `Unassigned ${what}` };
        },
        origin,
      );
    },
  );

  commands.handle('issues.setFieldMany', ({ keys, ...edit }, origin) => {
    const name = isRichFieldId(edit.field) ? 'field' : FIELD_NAMES[edit.field];
    return batch(
      distinct(keys).map((key) => ({
        key,
        call: {
          mutation: 'issueSetField',
          params: { key, ...edit },
        } as WriteCall,
      })),
      { kind: 'field' },
      (sent) => ({
        label: `Change the ${name} of ${batchName(sent)}`,
        done: `Changed the ${name} of ${batchName(sent)}`,
      }),
      origin,
    );
  });

  // An issue calendar's ⌥← ⌥→: the due date a day back or on, an undo step.
  const shiftDueDate = (key: string, days: number, record: boolean) => {
    const fields = runQuery(queries, 'issueFields', { key }).data;
    if (!fields) throw new Error(notStored(key).error);
    if (!fields.dueDate) throw new Error(`${key} has no due date.`);
    const value = addDays(fields.dueDate, days);
    write('issueSetField', { key, field: 'duedate', value }, { record });
    return value;
  };
  commands.handle('issues.dueDateEarlier', async ({ key }, origin) =>
    shiftDueDate(key, -1, !!origin.window),
  );
  commands.handle('issues.dueDateLater', async ({ key }, origin) =>
    shiftDueDate(key, 1, !!origin.window),
  );

  // Each issue keeps what it has, less what's taken off, plus what's added.
  // Fix versions go by name: each issue takes its own project's.
  commands.handle(
    'issues.editListMany',
    async ({ keys, field, add = [], remove = [] }, origin) => {
      const edit = async (key: string): Promise<Planned['call']> => {
        const fields = runQuery(queries, 'issueFields', { key }).data;
        if (!fields) return notStored(key);
        const set = (current: string[], next: string[]): Planned['call'] =>
          sameMembers(current, next)
            ? 'unchanged'
            : {
                mutation: 'issueSetField',
                params: { key, field, value: next },
              };
        if (field === 'labels') {
          return set(fields.labels, editedList(fields.labels, { add, remove }));
        }
        const { versions } = (await commands.run(
          'issues.versionChoices',
          { key },
          origin.window,
        )) ?? { versions: [] };
        // Its own project's version by that name, however it's spelled
        // there (`4.3` is `v4.3.0`): a release across projects.
        const idOf = (name: string) =>
          (
            versions.find((one) => one.name === name) ??
            versions.find((one) => sameRelease(one.name, name))
          )?.id;
        const current = fields.fixVersions.map(idOf);
        // Never drop a version it has by not knowing it.
        if (current.some((id) => id === undefined)) {
          return { error: 'Its fix versions aren’t all known here yet.' };
        }
        const missing = add.filter((name) => !idOf(name));
        if (missing.length > 0) {
          return { error: `Its project has no version ${missing.join(', ')}.` };
        }
        const ids = current as string[];
        return set(
          ids,
          editedList(ids, {
            add: add.flatMap((name) => idOf(name) ?? []),
            remove: remove.flatMap((name) => idOf(name) ?? []),
          }),
        );
      };
      const planned = await Promise.all(
        distinct(keys).map(async (key) => ({ key, call: await edit(key) })),
      );
      const name = FIELD_NAMES[field];
      return batch(
        planned,
        { kind: 'field', target: field },
        (sent) => ({
          label: `Change the ${name} of ${batchName(sent)}`,
          done: `Changed the ${name} of ${batchName(sent)}`,
        }),
        origin,
      );
    },
  );

  // Each issue by its own workflow (`planBatchMove`); one no move takes
  // there walks its route, as `issues.move` does, queued as one change; one
  // whose screen wants more comes back unmade, for a window's dialog or
  // another `issues.move` with what it names.
  commands.handle(
    'issues.moveMany',
    async ({ keys, to }, origin): Promise<BatchMoveOutcome> => {
      const all = distinct(keys);
      const candidates = (
        await Promise.all(
          all.map(async (key) => {
            const fields = runQuery(queries, 'issueFields', { key }).data;
            if (!fields) return [];
            const [read, routed] = await Promise.all([
              commands.run('issues.transitions', { key }, origin.window),
              commands.run('issues.routes', { key }, origin.window),
            ]);
            const moves =
              read?.state === 'ready' ? read.moves : (read?.state ?? 'failed');
            const routes = routed?.routes ?? [];
            return [{ key, status: fields.issue.status, moves, routes }];
          }),
        )
      ).flat();
      const steps = planBatchMove(candidates, to);
      const asks: BatchMoveOutcome['asks'] = [];
      const planned = await Promise.all(
        all.map(async (key): Promise<Planned[]> => {
          const step = steps.find((one) => one.key === key);
          if (!step) return [{ key, call: notStored(key) }];
          if (step.do === 'already') return [{ key, call: 'unchanged' }];
          if (step.do === 'cannot') {
            return [{ key, call: { error: step.reason } }];
          }
          const { statusId, via } = step;
          // Along its route: the outbox walks it in Jira (`walkTo`).
          if (via?.length) {
            const params = { key, statusId, via };
            return [{ key, call: { mutation: 'issueTransition', params } }];
          }
          const read = await commands.run(
            'issues.moveAsks',
            { key, statusId },
            origin.window,
          );
          if (read?.state === 'gone') {
            const error =
              'Jira’s workflow no longer leads there from where it is';
            return [{ key, call: { error } }];
          }
          const missing = read?.asks ? moveMissing(read.asks) : [];
          if (read?.to && read.asks && missing.length > 0) {
            asks.push({ key, statusId, to: read.to, asks: read.asks, missing });
            return [];
          }
          return [
            {
              key,
              call: { mutation: 'issueTransition', params: { key, statusId } },
            },
          ];
        }),
      );
      const along = steps.flatMap((step) =>
        step.do === 'move' && step.via?.length ? [step.key] : [],
      );
      const outcome = await batch(
        planned.flat(),
        { kind: 'transition', target: 'status' },
        (sent) => ({
          label: `Move ${batchName(sent)} to ${to.name}`,
          done: `Moved ${batchName(sent)} to ${to.name}${batchAlongNote(sent, along)}`,
        }),
        origin,
      );
      return { ...outcome, asks };
    },
  );

  // A move as Jira takes it: what its screen wants is asked of Jira first.
  // Nothing wanted (or Jira can't be asked): it goes to the outbox; else the
  // caller gets what to provide (a window opens its dialog).
  const move = async (
    {
      key,
      statusId,
      fields: given,
      named,
      worklog,
      logFirst,
      checked,
      approves,
    }: CommandParams<'issues.move'>,
    origin: CommandContext,
  ): Promise<MoveOutcome> => {
    // A status several moves away (docs/plans/playbooks.md › Status
    // routes), with nothing to answer on the way: walked along its route,
    // queued as one change the outbox walks in Jira from wherever the issue
    // is then. One move away, or no route seen: a move, as below.
    const plain = !given && !named && !worklog && !logFirst && !approves;
    if (plain) {
      const routes = await commands.run(
        'issues.routes',
        { key },
        origin.window,
      );
      const route = routes?.routes.find((one) => one.to.id === statusId);
      if (route) {
        write(
          'issueTransition',
          { key, statusId, via: route.via },
          { record: !!origin.window },
        );
        return { state: 'moved', via: route.via };
      }
    }
    let fields = given;
    if (!checked) {
      const read = await commands.run(
        'issues.moveAsks',
        { key, statusId },
        origin.window,
      );
      if (read?.state === 'gone') return { state: 'gone' };
      const to =
        read?.to ??
        runQuery(queries, 'issueFields', { key }).data?.statusChoices.find(
          (one) => one.id === statusId,
        ) ??
        null;
      const asks = read?.asks ?? null;
      if (named) {
        const byId = new Set(given?.map((one) => one.id));
        fields = [
          ...(given ?? []),
          ...namedMoveFields(asks, named).filter((one) => !byId.has(one.id)),
        ];
      }
      const missing = asks ? moveMissing(asks, { fields, worklog }) : [];
      if (to && asks && missing.length > 0) {
        return { state: 'asks', to, asks, missing };
      }
    }
    const record = !!origin.window;
    // An issue's changes reach Jira in order: the time, then the move.
    if (logFirst) write('worklogAdd', { key, ...logFirst }, { record });
    write(
      'issueTransition',
      {
        key,
        statusId,
        ...(fields?.length ? { fields } : {}),
        ...(worklog ? { worklog } : {}),
      },
      { record, also: approving(approves) },
    );
    return { state: 'moved' };
  };
  commands.handle('issues.move', move);

  // A move sent to Jira at once, answering what Jira did: a plugin walking
  // statuses one move at a time (docs/plans/status-walk-plugin.md) moves on
  // only once Jira has the one before.
  commands.handle('issues.moveNow', async ({ key, statusId }, origin) => {
    const moved = await move({ key, statusId }, origin);
    if (moved.state !== 'moved') return moved;
    const [pushed] = await outbox.whenPushed(
      [{ key, kind: 'transition' }],
      MOVE_NOW_WAIT,
    );
    if (pushed.state === 'failed')
      return { state: 'refused' as const, error: pushed.error };
    if (pushed.state === 'queued') return { state: 'queued' as const };
    const status =
      runQuery(queries, 'issueFields', { key }).data?.issue.status ?? null;
    return { state: 'moved' as const, status };
  });

  // A rule's Jira action, once the user agrees: the same verbs anyone runs.
  commands.handle('rules.approveAsk', async ({ id }, origin) => {
    const ask = rules.ask(id);
    if (!ask || ask.resolvedAt !== null)
      throw new Error('That is no longer waiting.');
    return performRuleAction(ask.action, ask.issueKey, id, origin);
  });
  commands.handle('rules.dismissAsk', async ({ id }, origin) => {
    const ask = rules.ask(id);
    if (!ask || ask.resolvedAt !== null)
      throw new Error('That is no longer waiting.');
    write('ruleAskDismiss', { id }, { record: !!origin.window });
  });

  const performRuleAction = async (
    ruleAction: Action,
    key: string,
    askId: string,
    origin: CommandContext,
  ): Promise<MoveOutcome | { state: 'done' }> => {
    const action = ruleActionOf(ruleAction, key);
    if (!action) throw new Error('That action has nothing to do in Jira.');
    const fields = runQuery(queries, 'issueFields', { key }).data;
    if (!fields) throw new Error(`${key} isn’t stored here.`);
    // A move goes through the move a user makes: what its screen asks for
    // opens the move's dialog.
    if (action.kind === 'move') {
      const status = fields.statusChoices.find((one) =>
        action.to.id ? one.id === action.to.id : one.name === action.to.name,
      );
      if (!status) {
        throw new Error(
          `${key} can’t move to ${action.to.name ?? 'that status'} from ${fields.issue.status.name}; it can move to ${fields.statusChoices.map((one) => one.name).join(', ')}.`,
        );
      }
      return move({ key, statusId: status.id, approves: askId }, origin);
    }
    // The rest: the one executor's write, with the ask resolved in the same step.
    const resolved = await actions.resolve(action);
    if ('error' in resolved) throw new Error(resolved.error);
    // A command (a playbook's run): it runs, then the ask is resolved; its
    // own steps are undone each as they were made.
    if ('command' in resolved) {
      await commands.run(
        resolved.command.id,
        resolved.command.params as never,
        origin.window,
      );
      rules.resolveAsk(askId, Date.now());
      return { state: 'done' };
    }
    write(resolved.call.mutation, resolved.call.params as never, {
      record: !!origin.window,
      also: approving(askId),
    });
    return { state: 'done' };
  };
}

/** One issue of a batch: its write, or that it's that way already, or why not. */
type Planned = {
  key: string;
  call: WriteCall | 'unchanged' | { error: string };
};

const distinct = (keys: readonly string[]) => [
  ...new Set(keys.map((key) => key.trim().toUpperCase())),
];

const notStored = (key: string) => ({ error: `${key} isn’t stored here.` });

const sameMembers = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((one) => b.includes(one));
