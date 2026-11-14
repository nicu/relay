// The handover before the user's own day off (shared/handover.ts): query
// `handover` read the same everywhere (My work's notice and Handover pane,
// MCP's `handover`), kept current here; `handover.post` posts its comments
// through the outbox (and hands issues on), one undo step from a window;
// `handover.copy` puts them on the clipboard as one message.

import type { BatchOutcome } from '../../shared/batch';
import { isoDate } from '../../shared/calendar';
import type { OutboxKind } from '../../shared/data/outbox';
import { topics, type Topic } from '../../shared/data/topics';
import {
  defaultHandoverComments,
  handoverMessage,
} from '../../shared/handover';
import type { AppContext } from '../core/context';
import type { Write, WriteCall } from '../data/mutations';
import type { Queries } from '../data/queries';
import type { Outbox } from '../sync/outbox';

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

export function registerHandover(
  { commands, stores }: AppContext,
  deps: {
    queries: Pick<Queries, 'handover'>;
    write: Write;
    outbox: Pick<Outbox, 'whenPushed'>;
    sync: {
      relate: (related: (changed: Topic) => Topic[]) => void;
      changed: (topics: Topic[]) => void;
    };
  },
) {
  const { queries, write, outbox, sync } = deps;
  const handover = topics.handover();

  // It reads the user's issues, their events and details, and product
  // knowledge: any of them moving changes it.
  sync.relate((changed) =>
    changed === topics.inbox() ||
    changed === topics.knowledge() ||
    changed.startsWith('list:') ||
    changed.startsWith('issue:')
      ? [handover]
      : [],
  );
  // So do the working days and days off, the calendar feed's too.
  stores.subscribe((id) => {
    if (id === 'app.preferences' || id === 'calendar.feed')
      sync.changed([handover]);
  });

  commands.handle(
    'handover.post',
    async ({ comments, reassign = [] }, origin) => {
      const calls: { key: string; kind: OutboxKind; call: WriteCall }[] = [
        ...comments
          .filter((comment) => comment.body.trim())
          .map((comment) => ({
            key: comment.key,
            kind: 'comment.add' as const,
            call: {
              mutation: 'issueCommentAdd' as const,
              params: { key: comment.key, body: comment.body.trim() },
            },
          })),
        ...reassign.map((to) => ({
          key: to.key,
          kind: 'assign' as const,
          call: {
            mutation: 'issueAssign' as const,
            params: {
              key: to.key,
              accountId: to.accountId,
              ...(to.name
                ? { person: { id: to.accountId, name: to.name } }
                : {}),
            },
          },
        })),
      ];
      const posted = calls.filter((c) => c.kind === 'comment.add').length;
      const handed = calls.length - posted;
      const results = write.all(
        calls.map(({ call }) => call),
        {
          record: !!origin.window,
          step: () => {
            const what = [
              posted
                ? plural(posted, 'handover comment', 'handover comments')
                : '',
              handed ? `${plural(handed, 'issue', 'issues')} handed on` : '',
            ]
              .filter(Boolean)
              .join(', ');
            return { label: `Post ${what}`, done: `Posted ${what}` };
          },
        },
      );
      const outcome: BatchOutcome = { changed: [], unchanged: [], refused: [] };
      const sent: { key: string; kind: OutboxKind }[] = [];
      calls.forEach(({ key, kind }, i) => {
        const result = results[i];
        if (result === 'unchanged') outcome.unchanged.push(key);
        else if (result === 'written') sent.push({ key, kind });
        else outcome.refused.push({ key, error: result.error });
      });
      for (const answer of await outbox.whenPushed(sent)) {
        if (answer.state === 'failed') {
          outcome.refused.push({ key: answer.key, error: answer.error });
        } else if (!outcome.changed.includes(answer.key)) {
          outcome.changed.push(answer.key);
        }
      }
      return outcome;
    },
  );

  commands.handle('handover.copy', async (params) => {
    const date = params?.date ?? isoDate(new Date());
    const { data } = await queries.handover({ date });
    const comments = params?.comments ?? defaultHandoverComments(data);
    const summaries = new Map(
      [...data.waiting, ...data.onlyYou].map((item) => [
        item.key,
        item.summary,
      ]),
    );
    const text = handoverMessage(comments, summaries);
    await commands.run('app.copyText', { text });
    await commands.run('app.toast', {
      message:
        comments.length > 0
          ? `Copied ${plural(comments.length, 'handover comment', 'handover comments')}`
          : 'Nothing to hand over',
    });
    return { text };
  });
}
