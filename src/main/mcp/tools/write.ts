// Triage tools: Inbox's read, done, not mine, snooze and wake. They run
// directly and are never recorded for undo, except that done, not mine and
// snooze on more than a few items at once go through approval when it's on
// (approved, they're the user's action and undoable).

import { z } from 'zod';
import type { SnoozeCondition } from '../../../shared/data/inbox';
import type { McpWriteCall } from '../../db/mcp-requests';
import type { McpCaller, McpToolDef } from '../types';
import {
  dateTime,
  ok,
  read,
  runNow,
  tool,
  writeOrAsk,
  type McpToolDeps,
} from './shared';

/** Ids per call: a client can't sweep Inbox in one go. */
const MAX_IDS = 20;
/** More items than this leaving Inbox at once asks first (when approval is on). */
const ASK_ABOVE = 3;

/** What a clearing tool's description adds. */
const MANY = ` More than ${ASK_ABOVE} items at once may wait for the user's approval (\`status: "pending"\`, see get_request).`;

const ids = z
  .array(z.string().min(1))
  .min(1)
  .max(MAX_IDS)
  .describe(
    `Inbox item ids, as get_inbox returns them (\`issue:ONE-12\`, ...); at most ${MAX_IDS}.`,
  );

export function writeTools(deps: McpToolDeps): McpToolDef[] {
  /** The ids that are in Inbox (listed or snoozed); throws when none are. */
  const known = (wanted: string[]) => {
    // Approval requests are the user's to decide; a client can't clear them.
    const requests = wanted.filter((id) => id.startsWith('request:'));
    if (requests.length) {
      throw new Error(
        `${requests.join(', ')} ${requests.length === 1 ? 'is an approval request' : 'are approval requests'}; only the user can approve or deny ${requests.length === 1 ? 'it' : 'them'} in Inbox. Check one with get_request.`,
      );
    }
    const { items, snoozed } = read(deps, 'inbox', {}).data;
    const present = new Set([...items, ...snoozed].map((item) => item.id));
    const found = [...new Set(wanted)].filter((id) => present.has(id));
    const missing = wanted.filter((id) => !present.has(id));
    if (found.length === 0) {
      throw new Error(
        `None of these are in Inbox: ${missing.join(', ')}. Item ids come from get_inbox; an item that was cleared is gone until something new happens on it.`,
      );
    }
    return { found, missing };
  };

  const triage = async (
    caller: McpCaller,
    wanted: string[],
    call: (found: string[]) => McpWriteCall,
    phrase: (what: string) => string,
    /** Items leave Inbox: many at once go through approval when it's on. */
    clears?: { tool: string; args: unknown },
  ) => {
    const { found, missing } = known(wanted);
    const what = found.length === 1 ? found[0] : `${found.length} items`;
    const extra = {
      ids: found,
      ...(missing.length ? { notInNeedsMe: missing } : {}),
    };
    if (clears && found.length > ASK_ABOVE) {
      const result = await writeOrAsk(deps, caller, {
        ...clears,
        call: call(found),
        summary: phrase(what),
      });
      return result.ok
        ? ok({ ...(result.data as Record<string, unknown>), ...extra })
        : result;
    }
    const done = await runNow(deps, caller, call(found), phrase(what));
    return ok({ ...done, ...extra });
  };

  return [
    tool({
      name: 'inbox_mark_read',
      mode: 'write',
      description:
        'Marks Inbox items read up to their newest event. They stay in Inbox.',
      input: { ids },
      run: ({ ids }, caller) =>
        triage(
          caller,
          ids,
          (found) => ({ mutation: 'inboxMarkRead', params: { ids: found } }),
          (w) => `mark ${w} as read`,
        ),
    }),
    tool({
      name: 'inbox_mark_unread',
      mode: 'write',
      description: 'Marks Inbox items unread again, from their first event.',
      input: { ids },
      run: ({ ids }, caller) =>
        triage(
          caller,
          ids,
          (found) => ({ mutation: 'inboxMarkUnread', params: { ids: found } }),
          (w) => `mark ${w} as unread`,
        ),
    }),
    tool({
      name: 'inbox_done',
      mode: 'write',
      description:
        "Marks Inbox items done: they leave Inbox until something new happens on them. Use inbox_dismiss instead when the item isn't the user's to handle." +
        MANY,
      input: { ids },
      run: ({ ids }, caller) =>
        triage(
          caller,
          ids,
          (found) => ({
            mutation: 'inboxClear',
            params: { ids: found, how: 'done' },
          }),
          (w) => `mark ${w} as done`,
          { tool: 'inbox_done', args: { ids } },
        ),
    }),
    tool({
      name: 'inbox_dismiss',
      mode: 'write',
      description:
        'Dismisses Inbox items as "not mine": they leave Inbox until something new happens on them, logged as dismissed rather than done.' +
        MANY,
      input: { ids },
      run: ({ ids }, caller) =>
        triage(
          caller,
          ids,
          (found) => ({
            mutation: 'inboxClear',
            params: { ids: found, how: 'dismissed' },
          }),
          (w) => `dismiss ${w}`,
          { tool: 'inbox_dismiss', args: { ids } },
        ),
    }),
    tool({
      name: 'inbox_snooze',
      mode: 'write',
      description:
        'Hides Inbox items until a time, until something happens on the issue, or both (whichever comes first). They show under `snoozed` in get_inbox meanwhile; inbox_wake brings them back early.' +
        MANY,
      input: {
        ids,
        until: z
          .string()
          .optional()
          .describe(
            'When they come back, as an ISO 8601 date-time with offset (2026-10-12T09:00:00+02:00).',
          ),
        condition: z
          .enum(['statusChange', 'anyChange'])
          .optional()
          .describe(
            'Or come back when the status changes (`statusChange`) or anything happens (`anyChange`).',
          ),
      },
      run: ({ ids, until, condition }, caller) => {
        if (!until && !condition) {
          throw new Error(
            'Give `until` (a date-time), `condition`, or both, so the items know when to come back.',
          );
        }
        let at: number | undefined;
        if (until) {
          at = dateTime(until);
          if (at <= (deps.now ?? Date.now)())
            throw new Error('`until` is in the past; pick a later time.');
        }
        const snoozeCondition: SnoozeCondition | undefined = condition
          ? { kind: condition }
          : undefined;
        return triage(
          caller,
          ids,
          (found) => ({
            mutation: 'inboxSnooze',
            params: { ids: found, until: at, condition: snoozeCondition },
          }),
          (w) => `snooze ${w}`,
          { tool: 'inbox_snooze', args: { ids, until, condition } },
        );
      },
    }),
    tool({
      name: 'inbox_wake',
      mode: 'write',
      description: 'Brings snoozed Inbox items back now.',
      input: { ids },
      run: ({ ids }, caller) =>
        triage(
          caller,
          ids,
          (found) => ({ mutation: 'inboxWake', params: { ids: found } }),
          (w) => `bring back ${w}`,
        ),
    }),
  ];
}
