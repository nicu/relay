import type { AppContext } from '../core/context';
import type { CommandContext } from '../core/commands';
import type { Write, WriteAlso } from '../data/mutations';
import { runQuery, type Queries } from '../data/queries';
import type { RulesRepository } from '../db/rules';
import type { Outbox } from '../sync/outbox';
import type { CommandParams } from '../../shared/commands';
import type {
  DraftPublishOutcome,
  MoveOutcome,
} from '../../shared/data/models';
import { topics, type Topic } from '../../shared/data/topics';
import { anyUnread } from '../../shared/inbox-items';
import { moveMissing } from '../../shared/move';
import { ruleFieldValue } from '../../shared/rules/actions';
import type { Action } from '../../shared/rules/model';
import { isDraftIssueKey } from '../../shared/new-issue';
import { isDraftId } from '../../shared/timesheet';

/**
 * Commands that change data and need no window: each runs the same from a
 * click, a shortcut, a menu, MCP or anything else in main. What comes from a
 * window is the user's own action, an undo step; a caller with no window
 * (automation) isn't recorded. Choosing or asking (a status menu, a move's
 * dialog) stays the window's: it reads the outcome these return.
 */
export function registerWriteCommands(
  context: AppContext,
  write: Write,
  queries: Queries,
  rules: Pick<RulesRepository, 'ask' | 'resolveAsk' | 'reopenAsk'>,
  changed: (topics: Topic[]) => void,
  outbox: Pick<Outbox, 'discard' | 'newIssueAt' | 'whenPublished'>,
) {
  const { commands, stores } = context;

  // A rule's ask, resolved by the change it asked for and back with its undo.
  const approving = (id: string | undefined): WriteAlso | undefined =>
    id
      ? {
          apply: () => rules.resolveAsk(id, Date.now()),
          revert: () => rules.reopenAsk(id),
          topics: [topics.inbox()],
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

  commands.handle('inbox.wake', ({ ids }, origin) =>
    write('inboxWake', { ids }, { record: !!origin.window }),
  );
  // Read if any of them is unread, else all back to unread.
  commands.handle('inbox.toggleReadOf', ({ ids }, origin) => {
    const { items } = runQuery(queries, 'inbox', {}).data;
    const record = !!origin.window;
    if (anyUnread(items, ids)) write('inboxMarkRead', { ids }, { record });
    else write('inboxMarkUnread', { ids }, { record });
  });

  // A calendar entry is time logged or a draft of it: each goes its own way.
  commands.handle('worklog.delete', ({ ids }, origin) => {
    const record = !!origin.window;
    const drafts = ids.filter(isDraftId);
    if (drafts.length > 0) {
      write('worklogDraftsDiscard', { ids: drafts }, { record });
    }
    for (const id of ids) {
      if (!isDraftId(id)) write('worklogDelete', { id }, { record });
    }
  });

  // A drag on the Timesheet: a draft moves locally, a worklog through the outbox.
  commands.handle('worklog.move', ({ id, startedAt }, origin) =>
    write(
      isDraftId(id) ? 'worklogDraftsMove' : 'worklogMove',
      { id, startedAt },
      { record: !!origin.window },
    ),
  );
  commands.handle('worklog.resize', ({ id, seconds }, origin) =>
    write(
      isDraftId(id) ? 'worklogDraftsMove' : 'worklogMove',
      { id, seconds },
      { record: !!origin.window },
    ),
  );

  // A new issue goes as a draft does, its comments with it, and undo brings
  // them all back. Any other change has its own way back: its base.
  commands.handle('outbox.discard', ({ id }, origin) => {
    const key = outbox.newIssueAt(id);
    if (key) {
      write('issueDraftDiscard', { keys: [key] }, { record: !!origin.window });
    } else outbox.discard(id);
  });

  commands.handle('issue.assignToMe', ({ key }, origin) => {
    const connection = stores.get('jira.connection');
    if (connection?.status !== 'connected') {
      throw new Error('Connect to Jira to take an issue.');
    }
    write(
      'issueAssign',
      { key, accountId: connection.account.id },
      { record: !!origin.window },
    );
  });
  commands.handle('issue.unassign', ({ key }, origin) =>
    write('issueAssign', { key, accountId: null }, { record: !!origin.window }),
  );

  commands.handle('issue.removeRelation', (params, origin) =>
    write('issueRelationRemove', params, { record: !!origin.window }),
  );
  commands.handle('issue.removeAttachment', (params, origin) =>
    write('issueAttachmentRemove', params, { record: !!origin.window }),
  );
  commands.handle('comment.delete', ({ key, id }, origin) =>
    write('issueCommentDelete', { key, id }, { record: !!origin.window }),
  );

  // Waits for Jira's answer: the window opens what it came to, or stays on
  // the draft (outbox.whenPublished).
  commands.handle(
    'issue.publishDraft',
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
          error: error instanceof Error ? error.message : String(error),
        };
      }
      return outbox.whenPublished(key);
    },
  );
  commands.handle('issue.discardDraft', ({ key }, origin) => {
    if (isDraftIssueKey(key)) {
      write('issueDraftDiscard', { keys: [key] }, { record: !!origin.window });
    }
  });
  commands.handle('issue.publishDrafts', async ({ keys }, origin) => {
    const drafts = [...new Set(keys)].filter(isDraftIssueKey);
    if (drafts.length === 0) return [];
    try {
      write('issueDraftPublish', { keys: drafts }, { record: !!origin.window });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return drafts.map((key) => ({
        state: 'failed' as const,
        key,
        error: message,
      }));
    }
    return Promise.all(drafts.map((key) => outbox.whenPublished(key)));
  });
  commands.handle('issue.discardDrafts', ({ keys }, origin) => {
    const drafts = [...new Set(keys)].filter(isDraftIssueKey);
    if (drafts.length > 0) {
      write('issueDraftDiscard', { keys: drafts }, { record: !!origin.window });
    }
  });

  // A move as Jira takes it: what its screen wants is asked of Jira first.
  // Nothing wanted (or Jira can't be asked): it goes to the outbox; else the
  // caller gets what to provide (a window opens its dialog).
  const move = async (
    {
      key,
      statusId,
      fields,
      worklog,
      logFirst,
      checked,
      approves,
    }: CommandParams<'issue.move'>,
    origin: CommandContext,
  ): Promise<MoveOutcome> => {
    if (!checked) {
      const read = await commands.run(
        'issues.moveAsks',
        { key, statusId },
        origin.window,
      );
      if (read?.state === 'gone') return { state: 'gone' };
      const missing = read?.asks
        ? moveMissing(read.asks, { fields, worklog })
        : [];
      if (read?.to && read.asks && missing.length > 0) {
        return { state: 'asks', to: read.to, asks: read.asks, missing };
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
  commands.handle('issue.move', move);

  // A rule's Jira action, once the user agrees: the same verbs anyone runs.
  commands.handle('inbox.approveAsk', async ({ id }, origin) => {
    const ask = rules.ask(id);
    if (!ask || ask.resolvedAt !== null)
      throw new Error('That is no longer waiting.');
    return performRuleAction(ask.action, ask.issueKey, id, origin);
  });

  const performRuleAction = async (
    action: Action,
    key: string,
    askId: string,
    origin: CommandContext,
  ): Promise<MoveOutcome | { state: 'done' }> => {
    const record = !!origin.window;
    const also = approving(askId);
    const fields = runQuery(queries, 'issueFields', { key }).data;
    if (!fields) throw new Error(`${key} isn't stored here.`);
    switch (action.do) {
      case 'transition': {
        const to = action.to;
        const status =
          to &&
          fields.statusChoices.find((one) =>
            to.id ? one.id === to.id : one.name === to.name,
          );
        if (!status) {
          throw new Error(
            `${key} can't move to ${to?.name ?? 'that status'} from ${fields.issue.status.name}.`,
          );
        }
        return move({ key, statusId: status.id, approves: askId }, origin);
      }
      case 'comment':
        write('issueCommentAdd', { key, body: action.text }, { record, also });
        return { state: 'done' };
      case 'set_field': {
        const set = ruleFieldValue(action.field, action.value, fields);
        write('issueSetField', { key, ...set }, { record, also });
        return { state: 'done' };
      }
      case 'add_to_release': {
        const { versions } = (await commands.run(
          'issues.versionChoices',
          { key },
          origin.window,
        )) ?? { versions: [] };
        const next = action.version === 'next_unreleased';
        // Jira lists unreleased versions oldest first: the next is the first.
        const target = next
          ? versions.find((one) => one.unreleased)
          : versions.find((one) => one.name === action.version);
        if (!target) {
          throw new Error(
            next
              ? `${key}'s project has no unreleased version.`
              : `${key}'s project has no version ${action.version}.`,
          );
        }
        const kept = versions.filter(
          (one) =>
            one.id !== target.id && fields.fixVersions.includes(one.name),
        );
        write(
          'issueSetField',
          {
            key,
            field: 'fixVersions',
            value: [...kept, target].map((one) => one.id),
          },
          { record, also },
        );
        return { state: 'done' };
      }
      default:
        throw new Error('That action has nothing to do in Jira.');
    }
  };
}
