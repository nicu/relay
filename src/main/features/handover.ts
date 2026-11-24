// The handover, any day (shared/handover.ts): query `handover` read the
// same everywhere (My work, MCP's `handover`), kept current here;
// `handover.copy` puts its comments on the clipboard as one message.

import { isoDate } from '../../shared/calendar';
import { topics, type Topic } from '../../shared/data/topics';
import {
  defaultHandoverComments,
  handoverMessage,
} from '../../shared/handover';
import { plural } from '../../shared/format';
import type { AppContext } from '../core/context';
import type { Queries } from '../data/queries';

export function registerHandover(
  { commands, stores }: AppContext,
  deps: {
    queries: Pick<Queries, 'handover'>;
    sync: {
      relate: (related: (changed: Topic) => Topic[]) => void;
      changed: (topics: Topic[]) => void;
    };
  },
) {
  const { queries, sync } = deps;
  const handover = topics.handover();

  // It reads the user's issues, their events and details, and the
  // releases' dates: any of them moving changes it.
  sync.relate((changed) =>
    changed === topics.inbox() ||
    changed === topics.releases() ||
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

  commands.handle('handover.copy', async (params, origin) => {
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
    await commands.run('app.copyText', { text }, origin.window);
    await commands.run(
      'app.toast',
      {
        message:
          comments.length > 0
            ? `Copied ${plural(comments.length, 'handover comment', 'handover comments')}`
            : 'Nothing to hand over',
      },
      origin.window,
    );
    return { text };
  });
}
